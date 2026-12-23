package config

import (
	"crypto"
	"fmt"
	"net/netip"
	"net/url"
	"regexp"
	"strings"
	"unicode"

	"github.com/reearth/reearthx/servicetoken"
)

type ServiceCallerConfig struct {
	Host     string
	Timeout  int
	TokenURL string
	ClientID string
	Audience string
	Key      crypto.Signer
}

// ServiceCaller returns nil when none of the service caller settings are set.
func (c AccountsAPIConfig) ServiceCaller() (*ServiceCallerConfig, error) {
	audience := strings.TrimSpace(c.Audience)
	clientID := strings.TrimSpace(c.ClientID)
	tokenURL := strings.TrimSpace(c.TokenURL)
	clientKey := strings.TrimSpace(c.ClientKey)

	settings := []struct{ env, value string }{
		{"REEARTH_ACCOUNTSAPI_AUDIENCE", audience},
		{"REEARTH_ACCOUNTSAPI_CLIENTID", clientID},
		{"REEARTH_ACCOUNTSAPI_TOKENURL", tokenURL},
		{"REEARTH_ACCOUNTSAPI_CLIENTKEY", clientKey},
	}
	var missing []string
	for _, s := range settings {
		if s.value == "" {
			missing = append(missing, s.env)
		}
	}
	if len(missing) == len(settings) {
		return nil, nil
	}
	if len(missing) > 0 {
		return nil, fmt.Errorf("accounts service caller: set all or none of the service caller settings; missing %s", strings.Join(missing, ", "))
	}

	if err := requireSecureURL("REEARTH_ACCOUNTSAPI_TOKENURL", tokenURL); err != nil {
		return nil, err
	}
	if err := requireSecureURL("REEARTH_ACCOUNTSAPI_HOST", c.Host); err != nil {
		return nil, err
	}

	key, err := servicetoken.ParsePrivateKeyPEM([]byte(clientKey))
	if err != nil {
		return nil, fmt.Errorf("accounts service caller: REEARTH_ACCOUNTSAPI_CLIENTKEY: %w", err)
	}

	return &ServiceCallerConfig{
		Host:     c.Host,
		Timeout:  c.Timeout,
		TokenURL: tokenURL,
		ClientID: clientID,
		Audience: audience,
		Key:      key,
	}, nil
}

// requireSecureURL allows plain http only for an explicitly local host, as
// accounts ADR-0002 does. Errors name the env var and never quote the value.
func requireSecureURL(env, raw string) error {
	u, err := url.Parse(raw)
	if err != nil || u.Hostname() == "" || strings.IndexFunc(u.Hostname(), func(r rune) bool { return r > unicode.MaxASCII }) >= 0 {
		return fmt.Errorf("accounts service caller: %s is not an absolute URL with an ASCII host", env)
	}
	if u.User != nil {
		return fmt.Errorf("accounts service caller: %s must not contain credentials", env)
	}
	switch u.Scheme {
	case "https":
		return nil
	case "http":
		if isLocalHost(u.Hostname()) {
			return nil
		}
	}
	return fmt.Errorf("accounts service caller: %s must use https unless its host is localhost, a loopback IP, or a single-label name", env)
}

// singleLabel matches localhost or a compose service name. It must start with
// a letter so numeric IPv4 forms such as 2852039166 or 0xa9fea9fe do not pass.
var singleLabel = regexp.MustCompile(`^[a-z][a-z0-9-]*$`)

func isLocalHost(host string) bool {
	host = strings.ToLower(host)
	if singleLabel.MatchString(host) {
		return true
	}
	addr, err := netip.ParseAddr(host)
	return err == nil && addr.Zone() == "" && addr.IsLoopback()
}
