package app

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/labstack/echo/v4"
	"github.com/reearth/reearth/server/internal/app/config"
	"github.com/stretchr/testify/assert"
)

func newSignupRequest(authHeader string) *http.Request {
	req := httptest.NewRequest(http.MethodPost, "/api/signup", nil)
	if authHeader != "" {
		req.Header.Set("Authorization", authHeader)
	}
	return req
}

func TestSignupDisabled(t *testing.T) {
	t.Run("rejects every request when no bypass token is presented", func(t *testing.T) {
		e := echo.New()
		req := newSignupRequest("")
		rec := httptest.NewRecorder()
		c := e.NewContext(req, rec)

		cfg := &ServerConfig{Config: &config.Config{SignupDisabled: true}}
		err := Signup(cfg)(c)

		httpErr, ok := err.(*echo.HTTPError)
		assert.True(t, ok)
		assert.Equal(t, http.StatusNotFound, httpErr.Code)
	})

	t.Run("rejects a malformed bypass token", func(t *testing.T) {
		e := echo.New()
		req := newSignupRequest("Bearer not-a-real-jwt")
		rec := httptest.NewRecorder()
		c := e.NewContext(req, rec)

		cfg := &ServerConfig{Config: &config.Config{
			SignupDisabled:              true,
			SignupBypassServiceAccounts: []string{"ci@example.iam.gserviceaccount.com"},
		}}
		err := Signup(cfg)(c)

		httpErr, ok := err.(*echo.HTTPError)
		assert.True(t, ok)
		assert.Equal(t, http.StatusNotFound, httpErr.Code)
	})

	t.Run("does not gate signup when SignupDisabled is false (today's default)", func(t *testing.T) {
		e := echo.New()
		req := newSignupRequest("")
		rec := httptest.NewRecorder()
		c := e.NewContext(req, rec)

		cfg := &ServerConfig{Config: &config.Config{SignupDisabled: false}}
		err := Signup(cfg)(c)

		httpErr, ok := err.(*echo.HTTPError)
		assert.True(t, ok)
		assert.NotEqual(t, http.StatusNotFound, httpErr.Code, "signup must not be gated when it is not disabled")
	})
}
