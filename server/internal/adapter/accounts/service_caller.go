package accounts

import (
	"context"
	"crypto"
	"errors"
	"fmt"
	"net/http"

	"github.com/reearth/reearth-accounts/server/pkg/gqlclient"
	gqluser "github.com/reearth/reearth-accounts/server/pkg/gqlclient/user"
	gqlworkspace "github.com/reearth/reearth-accounts/server/pkg/gqlclient/workspace"
	accountsID "github.com/reearth/reearth-accounts/server/pkg/id"
	accountsUser "github.com/reearth/reearth-accounts/server/pkg/user"
	accountsWorkspace "github.com/reearth/reearth-accounts/server/pkg/workspace"
	"github.com/reearth/reearthx/servicetoken"
)

type Settings struct {
	Host     string
	Timeout  int
	TokenURL string
	ClientID string
	Audience string
	Key      crypto.Signer
}

type Identity struct {
	User       *accountsUser.User
	Workspaces accountsWorkspace.List
}

type ServiceCaller struct {
	users      gqluser.Repo
	workspaces gqlworkspace.WorkspaceRepo
}

func NewServiceCaller(s Settings) (*ServiceCaller, error) {
	src, err := servicetoken.New(servicetoken.Config{
		TokenURL: s.TokenURL,
		ClientID: s.ClientID,
		Audience: s.Audience,
		Key:      s.Key,
	})
	if err != nil {
		return nil, fmt.Errorf("accounts service caller: %w", err)
	}
	t, err := servicetoken.NewTransport(src, s.Host, gqlclient.NewAccountsTransport(http.DefaultTransport, gqlclient.InternalServiceVisualizerAPI))
	if err != nil {
		return nil, fmt.Errorf("accounts service caller: %w", err)
	}

	c := gqlclient.NewClient(s.Host, s.Timeout, t)
	return &ServiceCaller{users: c.UserRepo, workspaces: c.WorkspaceRepo}, nil
}

func (s *ServiceCaller) Resolve(ctx context.Context, uid accountsID.UserID) (*Identity, error) {
	subject, err := servicetoken.User(uid.String())
	if err != nil {
		return nil, fmt.Errorf("accounts service caller: %w", err)
	}
	ctx = servicetoken.WithSubject(ctx, subject)

	u, err := s.users.FindMe(ctx)
	if err != nil {
		return nil, fmt.Errorf("accounts service caller: me: %w", err)
	}
	if u == nil || u.ID() != uid {
		return nil, errors.New("accounts service caller: me returned a different user than the act-as subject")
	}

	ws, err := s.workspaces.FindByUser(ctx, uid.String())
	if err != nil {
		return nil, fmt.Errorf("accounts service caller: findByUser: %w", err)
	}

	return &Identity{User: u, Workspaces: ws}, nil
}
