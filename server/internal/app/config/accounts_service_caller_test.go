package config

import (
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"encoding/pem"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func newKeyPEM(t *testing.T) string {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	require.NoError(t, err)
	der, err := x509.MarshalPKCS8PrivateKey(key)
	require.NoError(t, err)
	return string(pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: der}))
}

func TestAccountsAPIConfig_ServiceCaller(t *testing.T) {
	keyPEM := newKeyPEM(t)
	full := AccountsAPIConfig{
		Host:      "https://accounts.example.com",
		Timeout:   5,
		Audience:  "https://accounts",
		ClientID:  "visualizer",
		TokenURL:  "https://idp.example.com/oauth/token",
		ClientKey: keyPEM,
	}

	t.Run("off when none are set", func(t *testing.T) {
		sc, err := AccountsAPIConfig{Host: "http://accounts", Timeout: 5}.ServiceCaller()
		assert.NoError(t, err)
		assert.Nil(t, sc)
	})

	t.Run("on when all are set", func(t *testing.T) {
		sc, err := full.ServiceCaller()
		require.NoError(t, err)
		require.NotNil(t, sc)
		assert.Equal(t, full.Host, sc.Host)
		assert.Equal(t, 5, sc.Timeout)
		assert.Equal(t, full.TokenURL, sc.TokenURL)
		assert.Equal(t, "visualizer", sc.ClientID)
		assert.Equal(t, "https://accounts", sc.Audience)
		assert.NotNil(t, sc.Key)
	})

	t.Run("partial settings name the missing env vars", func(t *testing.T) {
		c := full
		c.TokenURL = ""
		c.ClientKey = ""
		sc, err := c.ServiceCaller()
		require.Error(t, err)
		assert.Nil(t, sc)
		assert.Contains(t, err.Error(), "REEARTH_ACCOUNTSAPI_TOKENURL")
		assert.Contains(t, err.Error(), "REEARTH_ACCOUNTSAPI_CLIENTKEY")
		assert.NotContains(t, err.Error(), "REEARTH_ACCOUNTSAPI_CLIENTID")
		assert.NotContains(t, err.Error(), "visualizer")
	})

	t.Run("a key that does not parse is refused without quoting it", func(t *testing.T) {
		garbage := "SENTINEL-not-a-key-0123456789"
		for name, key := range map[string]string{
			"not PEM":      garbage,
			"broken PEM":   string(pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: []byte(garbage)})),
			"wrong header": strings.Replace(keyPEM, "PRIVATE KEY", "PUBLIC KEY", 2),
		} {
			t.Run(name, func(t *testing.T) {
				c := full
				c.ClientKey = key
				sc, err := c.ServiceCaller()
				require.Error(t, err)
				assert.Nil(t, sc)
				assert.Contains(t, err.Error(), "REEARTH_ACCOUNTSAPI_CLIENTKEY")
				assert.NotContains(t, err.Error(), garbage)
				assert.NotContains(t, err.Error(), "-----BEGIN")
				assert.NotContains(t, err.Error(), keyPEM[40:80])
			})
		}
	})

	t.Run("surrounding whitespace is trimmed and blank counts as unset", func(t *testing.T) {
		c := full
		c.ClientID = "visualizer\n"
		c.Audience = " https://accounts "
		c.TokenURL = "\thttps://idp.example.com/oauth/token "
		c.ClientKey = "\n" + keyPEM + "\n"
		sc, err := c.ServiceCaller()
		require.NoError(t, err)
		assert.Equal(t, "visualizer", sc.ClientID)
		assert.Equal(t, "https://accounts", sc.Audience)
		assert.Equal(t, "https://idp.example.com/oauth/token", sc.TokenURL)

		sc, err = AccountsAPIConfig{Host: "http://accounts", ClientID: " ", Audience: "\t", TokenURL: "\n", ClientKey: "  "}.ServiceCaller()
		assert.NoError(t, err)
		assert.Nil(t, sc)

		c = full
		c.ClientID = "  "
		_, err = c.ServiceCaller()
		require.Error(t, err)
		assert.Contains(t, err.Error(), "REEARTH_ACCOUNTSAPI_CLIENTID")
	})

	t.Run("plain http is allowed only for an explicitly local host", func(t *testing.T) {
		for _, tc := range []struct {
			url string
			ok  bool
		}{
			{"https://idp.example.com/oauth/token", true},
			{"HTTPS://idp.example.com/oauth/token", true},
			{"http://localhost:8090", true},
			{"http://LOCALHOST:8090", true},
			{"http://127.0.0.1", true},
			{"http://127.0.0.1:8090", true},
			{"http://[::1]:8090", true},
			{"http://reearth-accounts:8090", true},
			{"http://mock-oauth2:8091", true},
			{"http://idp.example.com/oauth/token", false},
			{"http://accounts.localhost", false},
			{"http://10.0.0.5:8090", false},
			{"http://idp\u3002attacker\u3002example/", false},
			{"http://idp\uff0eattacker\uff0eexample/", false},
			{"http://idp\uff61attacker\uff61example/", false},
			{"https://idp\u3002example\u3002com/", false},
			{"http://0xa9fea9fe/", false},
			{"http://2852039166/", false},
			{"http://[fe80::1%25eth0]:8090", false},
			{"http://[2001:db8::1%25eth0]:8090", false},
			{"http://[::1%25lo]:8090", false},
			{"https://user:SENTINEL-pass@idp.example.com/token", false},
			{"http://user:SENTINEL-pass@localhost:8090", false},
			{"ftp://localhost/token", false},
			{"localhost:8090", false},
		} {
			for _, env := range []string{"REEARTH_ACCOUNTSAPI_TOKENURL", "REEARTH_ACCOUNTSAPI_HOST"} {
				t.Run(env+" "+tc.url, func(t *testing.T) {
					c := full
					if env == "REEARTH_ACCOUNTSAPI_TOKENURL" {
						c.TokenURL = tc.url
					} else {
						c.Host = tc.url
					}
					sc, err := c.ServiceCaller()
					if tc.ok {
						assert.NoError(t, err)
						assert.NotNil(t, sc)
						return
					}
					require.Error(t, err)
					assert.Nil(t, sc)
					assert.Contains(t, err.Error(), env)
					assert.NotContains(t, err.Error(), "SENTINEL")
					assert.NotContains(t, err.Error(), keyPEM[40:80])
				})
			}
		}
	})
}
