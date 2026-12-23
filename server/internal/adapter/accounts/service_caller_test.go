package accounts

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"

	accountsID "github.com/reearth/reearth-accounts/server/pkg/id"
	"github.com/reearth/reearth-accounts/server/pkg/role"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	sdktrace "go.opentelemetry.io/otel/sdk/trace"
)

const clientToken = "client-token-1"

func newKey(t *testing.T) *rsa.PrivateKey {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	require.NoError(t, err)
	return key
}

func countingServer(t *testing.T, h http.HandlerFunc) (*httptest.Server, *atomic.Int32) {
	t.Helper()
	var hits atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits.Add(1)
		h(w, r)
	}))
	t.Cleanup(srv.Close)
	return srv, &hits
}

func tokenEndpointOK(w http.ResponseWriter, _ *http.Request) {
	_ = json.NewEncoder(w).Encode(map[string]any{
		"access_token": clientToken,
		"token_type":   "Bearer",
		"expires_in":   3600,
	})
}

type fakeAccounts struct {
	srv  *httptest.Server
	meID accountsID.UserID
	wsID accountsID.WorkspaceID

	mu       sync.Mutex
	requests []*http.Request
	queries  []string
}

func newFakeAccounts(t *testing.T, meID accountsID.UserID) *fakeAccounts {
	t.Helper()
	f := &fakeAccounts{meID: meID, wsID: accountsID.NewWorkspaceID()}
	f.srv = httptest.NewServer(http.HandlerFunc(f.serve))
	t.Cleanup(f.srv.Close)
	return f
}

func (f *fakeAccounts) serve(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Query string `json:"query"`
	}
	if r.URL.Path != "/api/graphql" || json.NewDecoder(r.Body).Decode(&body) != nil {
		http.Error(w, "bad request", http.StatusBadRequest)
		return
	}
	f.mu.Lock()
	f.requests = append(f.requests, r)
	f.queries = append(f.queries, body.Query)
	f.mu.Unlock()

	uid := f.meID.String()
	var data map[string]any
	switch {
	case strings.Contains(body.Query, "findByUser("):
		data = map[string]any{"findByUser": []any{map[string]any{
			"id":    f.wsID.String(),
			"name":  "ws",
			"alias": "ws",
			"members": []any{map[string]any{
				"__typename": "WorkspaceUserMember",
				"userId":     uid,
				"role":       "owner",
				"user":       map[string]any{"id": uid, "name": "u", "email": "u@example.com"},
			}},
			"metadata": map[string]any{},
			"personal": true,
		}}}
	case strings.Contains(body.Query, "me{"):
		data = map[string]any{"me": map[string]any{
			"id":             uid,
			"name":           "u",
			"alias":          "u",
			"email":          "u@example.com",
			"latestLogoutAt": nil,
			"metadata":       map[string]any{"lang": "en", "theme": "default"},
			"host":           "",
			"myWorkspaceId":  f.wsID.String(),
			"auths":          []string{"auth0|u"},
		}}
	default:
		http.Error(w, "unexpected query", http.StatusBadRequest)
		return
	}
	_ = json.NewEncoder(w).Encode(map[string]any{"data": data})
}

func (f *fakeAccounts) seen() ([]*http.Request, []string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]*http.Request(nil), f.requests...), append([]string(nil), f.queries...)
}

func newCaller(t *testing.T, accountsURL, tokenURL string) *ServiceCaller {
	t.Helper()
	sc, err := NewServiceCaller(Settings{
		Host:     accountsURL,
		Timeout:  5,
		Audience: "https://accounts",
		ClientID: "visualizer",
		TokenURL: tokenURL,
		Key:      newKey(t),
	})
	require.NoError(t, err)
	return sc
}

func TestServiceCaller_Resolve(t *testing.T) {
	uid := accountsID.NewUserID()
	idp, fetches := countingServer(t, tokenEndpointOK)
	acc := newFakeAccounts(t, uid)
	sc := newCaller(t, acc.srv.URL, idp.URL)

	for range 2 {
		id, err := sc.Resolve(context.Background(), uid)
		require.NoError(t, err)
		assert.Equal(t, uid, id.User.ID())
		require.Len(t, id.Workspaces, 1)
		assert.Equal(t, acc.wsID, id.Workspaces[0].ID())
		assert.Equal(t, []accountsID.WorkspaceID{acc.wsID}, id.Workspaces.FilterByUserRole(uid, role.RoleOwner).IDs())
	}

	assert.Equal(t, int32(1), fetches.Load(), "the client token is fetched once and reused")
	reqs, queries := acc.seen()
	require.Len(t, reqs, 4)
	for i, r := range reqs {
		assert.Equal(t, "Bearer "+clientToken, r.Header.Get("Authorization"))
		assert.Equal(t, "user:"+uid.String(), r.Header.Get("X-Reearth-Act-As"))
		assert.Equal(t, "visualizer-api", r.Header.Get("X-Internal-Service"))
		if i%2 == 0 {
			assert.Contains(t, queries[i], "me{")
		} else {
			assert.Contains(t, queries[i], "findByUser(")
		}
	}
}

func TestServiceCaller_Resolve_TokenEndpointFails(t *testing.T) {
	idp, _ := countingServer(t, func(w http.ResponseWriter, _ *http.Request) {
		http.Error(w, `{"error":"invalid_client"}`, http.StatusUnauthorized)
	})
	acc := newFakeAccounts(t, accountsID.NewUserID())
	sc := newCaller(t, acc.srv.URL, idp.URL)

	_, err := sc.Resolve(context.Background(), acc.meID)
	require.Error(t, err)
	reqs, _ := acc.seen()
	assert.Empty(t, reqs, "no request reaches accounts without a client token")
}

func TestServiceCaller_Resolve_RefusesAnotherUser(t *testing.T) {
	idp, _ := countingServer(t, tokenEndpointOK)
	acc := newFakeAccounts(t, accountsID.NewUserID())
	sc := newCaller(t, acc.srv.URL, idp.URL)

	_, err := sc.Resolve(context.Background(), accountsID.NewUserID())
	require.Error(t, err)
	_, queries := acc.seen()
	require.Len(t, queries, 1, "findByUser is not called after a mismatched me")
	assert.Contains(t, queries[0], "me{")
}

func TestServiceCaller_Resolve_DoesNotFollowRedirects(t *testing.T) {
	target, targetHits := countingServer(t, func(w http.ResponseWriter, r *http.Request) {
		tokenEndpointOK(w, r)
	})
	redirect := func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, target.URL+r.URL.Path, http.StatusTemporaryRedirect)
	}

	t.Run("token endpoint", func(t *testing.T) {
		idp, _ := countingServer(t, redirect)
		acc := newFakeAccounts(t, accountsID.NewUserID())
		sc := newCaller(t, acc.srv.URL, idp.URL)

		_, err := sc.Resolve(context.Background(), acc.meID)
		require.Error(t, err)
		reqs, _ := acc.seen()
		assert.Empty(t, reqs)
		assert.Zero(t, targetHits.Load(), "the client assertion is not re-posted to the redirect target")
	})

	t.Run("accounts", func(t *testing.T) {
		idp, _ := countingServer(t, tokenEndpointOK)
		acc, _ := countingServer(t, redirect)
		sc := newCaller(t, acc.URL, idp.URL)

		_, err := sc.Resolve(context.Background(), accountsID.NewUserID())
		require.Error(t, err)
		assert.Zero(t, targetHits.Load(), "the client token is not sent to the redirect target")
	})
}

func TestServiceCaller_Resolve_PropagatesTraceContext(t *testing.T) {
	idp, _ := countingServer(t, tokenEndpointOK)
	acc := newFakeAccounts(t, accountsID.NewUserID())
	sc := newCaller(t, acc.srv.URL, idp.URL)

	ctx, span := sdktrace.NewTracerProvider().Tracer("visualizer").Start(context.Background(), "import")
	defer span.End()
	_, err := sc.Resolve(ctx, acc.meID)
	require.NoError(t, err)

	reqs, _ := acc.seen()
	require.NotEmpty(t, reqs)
	traceID := span.SpanContext().TraceID().String()
	for _, r := range reqs {
		assert.Contains(t, r.Header.Get("traceparent"), traceID)
	}
}
