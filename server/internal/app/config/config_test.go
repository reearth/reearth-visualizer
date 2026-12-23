package config

import (
	"reflect"
	"regexp"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestReadConfig(t *testing.T) {
	clientID := "client"

	cfg, err := ReadConfig(false)
	assert.NoError(t, err)
	assert.Nil(t, cfg.Auth)
	assert.Empty(t, cfg.Auths())

	t.Setenv("REEARTH_AUTH", `[{"iss":"bar"}]`)
	t.Setenv("REEARTH_AUTH_ISS", "hoge")
	t.Setenv("REEARTH_WEB", "a:1,b:2")
	t.Setenv("REEARTH_WEB_CONFIG", `{"c":3}`)
	cfg, err = ReadConfig(false)
	assert.NoError(t, err)
	assert.Equal(t, AuthConfigs([]AuthConfig{{ISS: "bar"}}), cfg.Auth)
	assert.Equal(t, AuthConfigs{
		{ISS: "hoge"}, // REEARTH_AUTH_*
		{ISS: "bar"},  // REEARTH_AUTH
	}, cfg.Auths())
	assert.Equal(t, "hoge", cfg.Auth_ISS)
	assert.Equal(t, "", cfg.Auth_AUD)
	assert.Equal(t, map[string]any{"a": "1", "b": "2", "c": float64(3)}, cfg.WebConfig())

	t.Setenv("REEARTH_AUTH_AUD", "foo")
	t.Setenv("REEARTH_AUTH0_DOMAIN", "foo")
	t.Setenv("REEARTH_AUTH0_CLIENTID", clientID)
	t.Setenv("REEARTH_WEB", "")
	cfg, err = ReadConfig(false)
	assert.NoError(t, err)
	assert.Equal(t, AuthConfigs{
		{ISS: "https://foo/", ClientID: &clientID}, // Auth0
		{ISS: "hoge", AUD: []string{"foo"}},        // REEARTH_AUTH_*
		{ISS: "bar"},                               // REEARTH_AUTH
	}, cfg.Auths())
	assert.Equal(t, "foo", cfg.Auth_AUD)
	assert.Equal(t, map[string]string{}, cfg.Web)

	t.Setenv("REEARTH_EXT_PLUGIN", "https://hoge.com/myplugin,https://hoge.com/myplugin2")
	cfg, err = ReadConfig(false)
	assert.NoError(t, err)
	assert.Equal(t, []string{"https://hoge.com/myplugin", "https://hoge.com/myplugin2"}, cfg.Ext_Plugin)
}

func TestConfig_Print_MasksPublishedGatewayTokens(t *testing.T) {
	c := &Config{}
	c.Visualizer.PublishedGateway.Token = "SENTINEL_CURRENT_TOKEN"
	c.Visualizer.PublishedGateway.PreviousToken = "SENTINEL_PREVIOUS_TOKEN"

	s := c.Print()

	assert.NotContains(t, s, "SENTINEL_CURRENT_TOKEN")
	assert.NotContains(t, s, "SENTINEL_PREVIOUS_TOKEN")
}

func TestReadConfig_CMS(t *testing.T) {
	t.Setenv("SKIP_DOTENV", "true")

	cfg, err := ReadConfig(false)
	assert.NoError(t, err)
	assert.Equal(t, CMSConfig{Timeout: 10}, cfg.Visualizer.CMS)

	t.Setenv("REEARTH_VISUALIZER_GRPC_ENDPOINT_CMS", "cms:50052")
	t.Setenv("REEARTH_VISUALIZER_GRPC_TOKEN_CMS", "token")
	t.Setenv("REEARTH_VISUALIZER_GRPC_USE_TLS", "true")
	t.Setenv("REEARTH_VISUALIZER_GRPC_TIMEOUT_CMS", "5")
	cfg, err = ReadConfig(false)
	assert.NoError(t, err)
	assert.Equal(t, CMSConfig{Endpoint: "cms:50052", Token: "token", UseTLS: true, Timeout: 5}, cfg.Visualizer.CMS)
}

func TestConfig_Print_MasksCMSToken(t *testing.T) {
	c := &Config{}
	c.Visualizer.CMS.Token = "SENTINEL_CMS_TOKEN"

	assert.NotContains(t, c.Print(), "SENTINEL_CMS_TOKEN")
}

func Test_AddHTTPScheme(t *testing.T) {
	assert.Equal(t, "http://a", addHTTPScheme("a"))
	assert.Equal(t, "http://a", addHTTPScheme("http://a"))
	assert.Equal(t, "https://a", addHTTPScheme("https://a"))
}

func TestReadConfig_AccountsAPIServiceCaller(t *testing.T) {
	t.Setenv("SKIP_DOTENV", "true")
	t.Setenv("REEARTH_ACCOUNTSAPI_AUDIENCE", "https://accounts")
	t.Setenv("REEARTH_ACCOUNTSAPI_CLIENTID", "visualizer")
	t.Setenv("REEARTH_ACCOUNTSAPI_TOKENURL", "https://idp/oauth/token")
	t.Setenv("REEARTH_ACCOUNTSAPI_CLIENTKEY", "key")

	cfg, err := ReadConfig(false)
	assert.NoError(t, err)
	assert.Equal(t, AccountsAPIConfig{
		Host:      "http://localhost:8090",
		Timeout:   30,
		Audience:  "https://accounts",
		ClientID:  "visualizer",
		TokenURL:  "https://idp/oauth/token",
		ClientKey: "key",
	}, cfg.AccountsAPI)
}

func TestConfig_Print_MasksAccountsClientKey(t *testing.T) {
	c := &Config{}
	c.AccountsAPI.ClientKey = "-----BEGIN PRIVATE KEY-----\nSENTINEL_KEY_LINE\n-----END PRIVATE KEY-----\n"

	s := c.Print()

	assert.NotContains(t, s, "SENTINEL_KEY_LINE")
	assert.NotContains(t, s, "BEGIN PRIVATE KEY")
}

func TestConfig_Print_MasksEverySecretField(t *testing.T) {
	c := &Config{}
	var sentinels []string
	fillSecrets(t, reflect.ValueOf(c).Elem(), "", &sentinels)
	require.NotEmpty(t, sentinels)

	assert.NotContains(t, c.Print(), "SENTINEL")

	want := &Config{}
	fillSecrets(t, reflect.ValueOf(want).Elem(), "", &[]string{})
	assert.Equal(t, want, c, "Print changed the live config")
}

var secretFieldName = regexp.MustCompile(`(?i)(secret|token|password|key|credential|dsn|^api$|^db$|^uri$)`)

func fillSecrets(t *testing.T, v reflect.Value, path string, sentinels *[]string) {
	switch v.Kind() {
	case reflect.Pointer:
		if v.IsNil() && v.Type().Elem().Kind() == reflect.Struct {
			v.Set(reflect.New(v.Type().Elem()))
		}
		if !v.IsNil() {
			fillSecrets(t, v.Elem(), path, sentinels)
		}
	case reflect.Slice:
		if v.Len() == 0 && v.CanSet() {
			v.Set(reflect.MakeSlice(v.Type(), 1, 1))
		}
		for i := 0; i < v.Len(); i++ {
			fillSecrets(t, v.Index(i), path, sentinels)
		}
	case reflect.Struct:
		for i := 0; i < v.NumField(); i++ {
			f := v.Type().Field(i)
			if !f.IsExported() {
				continue
			}
			fv := v.Field(i)
			name := path + "." + f.Name
			if fv.Kind() == reflect.Pointer && fv.Type().Elem().Kind() == reflect.String {
				if fv.IsNil() {
					fv.Set(reflect.New(fv.Type().Elem()))
				}
				fv = fv.Elem()
			}
			if secretFieldName.MatchString(f.Name) && !strings.HasSuffix(f.Name, "URL") {
				sentinel := "SENTINEL\"\\\n" + name
				switch {
				case fv.Kind() == reflect.String:
					fv.SetString(sentinel)
				case fv.Kind() == reflect.Slice && fv.Type().Elem().Kind() == reflect.String:
					fv.Set(reflect.ValueOf([]string{sentinel}).Convert(fv.Type()))
				case fv.Kind() == reflect.Map && fv.Type().Elem().Kind() == reflect.String:
					m := reflect.MakeMap(fv.Type())
					m.SetMapIndex(reflect.ValueOf("k").Convert(fv.Type().Key()), reflect.ValueOf(sentinel).Convert(fv.Type().Elem()))
					fv.Set(m)
				case fv.Kind() == reflect.Map, fv.Kind() == reflect.Interface,
					fv.Kind() == reflect.Slice && fv.Type().Elem().Kind() != reflect.Struct:
					t.Errorf("%s has type %s, which this test cannot fill: add a case for it", name, fv.Type())
				default:
					fillSecrets(t, fv, name, sentinels)
					continue
				}
				*sentinels = append(*sentinels, sentinel)
				continue
			}
			fillSecrets(t, fv, name, sentinels)
		}
	}
}
