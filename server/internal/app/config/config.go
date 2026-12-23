package config

import (
	"net/url"
	"os"
	"slices"
	"strings"
	"time"

	"github.com/joho/godotenv"
	"github.com/k0kubun/pp/v3"
	"github.com/kelseyhightower/envconfig"
	"github.com/reearth/reearthx/appx"
	"github.com/reearth/reearthx/log"
	"github.com/reearth/reearthx/mailer"
	"github.com/samber/lo"
)

const configPrefix = "reearth"

func init() {
	pp.Default.SetColoringEnabled(false)
}

type Mailer mailer.Mailer
type Config struct {
	mailer.Config
	Port                        string            `default:"8080" envconfig:"PORT"`
	ServerHost                  string            `pp:",omitempty"`
	Host                        string            `default:"http://localhost:8080"`
	Host_Web                    string            `pp:",omitempty"`
	Dev                         bool              `pp:",omitempty"`
	DB                          string            `default:"mongodb://localhost"`
	DB_Account                  string            `default:"reearth" pp:",omitempty"`
	DB_Users                    []appx.NamedURI   `pp:",omitempty"`
	DB_Vis                      string            `default:"reearth" pp:",omitempty"`
	GraphQL                     GraphQLConfig     `pp:",omitempty"`
	Published                   PublishedConfig   `pp:",omitempty"`
	GCPProject                  string            `envconfig:"GOOGLE_CLOUD_PROJECT" pp:",omitempty"`
	OtelEnabled                 bool              `envconfig:"REEARTH_OTEL_ENABLED" default:"false"`
	OtelEndpoint                string            `envconfig:"REEARTH_OTEL_ENDPOINT" default:"localhost:4317"`
	OtelExporterType            string            `envconfig:"REEARTH_OTEL_EXPORTER_TYPE" default:"otlp"` // otlp, jaeger, or gcp
	OtelBatchTimeout            time.Duration     `envconfig:"REEARTH_OTEL_BATCH_TIMEOUT" default:"1s"`   // seconds
	OtelMaxExportBatchSize      int               `envconfig:"REEARTH_OTEL_MAX_EXPORT_BATCH_SIZE" default:"512"`
	OtelMaxQueueSize            int               `envconfig:"REEARTH_OTEL_MAX_QUEUE_SIZE" default:"2048"`
	OtelSamplingRatio           float64           `envconfig:"REEARTH_OTEL_SAMPLING_RATIO" default:"1.0"` // 0.0 to 1.0
	Profiler                    string            `pp:",omitempty"`
	Tracer                      string            `pp:",omitempty"`
	TracerSample                float64           `default:"0.01" envconfig:"REEARTH_TRACER_SAMPLE" pp:",omitempty"`
	Marketplace                 MarketplaceConfig `pp:",omitempty"`
	AssetBaseURL                string            `default:"http://localhost:8080/assets"`
	Origins                     []string          `pp:",omitempty"`
	Web_Disabled                bool              `pp:",omitempty"`
	Web_App_Disabled            bool              `pp:",omitempty"`
	Web                         map[string]string `pp:",omitempty"`
	Web_Config                  JSON              `pp:",omitempty"`
	Web_Title                   string            `pp:",omitempty"`
	Web_FaviconURL              string            `pp:",omitempty"`
	SignupSecret                string            `pp:",omitempty"`
	SignupDisabled              bool              `pp:",omitempty"`
	SignupBypassServiceAccounts []string          `pp:",omitempty"`
	HTTPSREDIRECT               bool              `pp:",omitempty"`

	// PubSubPushServiceAccounts are the expected `email` claims on OIDC tokens attached to
	// requests against /api/import-project and /api/storage-event (SEC-02). /api/import-project
	// is triggered by a GCS Cloud Function and /api/storage-event by a Pub/Sub push
	// subscription, so these may end up as two different service accounts once both are
	// configured to sign their requests -- hence a list, not a single value.
	PubSubPushServiceAccounts []string `pp:",omitempty"`

	// DisablePubSubPushAuth turns off token verification for /api/import-project and
	// /api/storage-event entirely. Required for local dev and tests, where nothing signs
	// real tokens -- but it must be set explicitly: an empty PubSubPushServiceAccounts on
	// its own does NOT disable verification, so a missing/misconfigured value in production
	// fails closed (rejects the request) instead of silently reopening SEC-02.
	DisablePubSubPushAuth bool `pp:",omitempty"`

	// storage
	GCS GCSConfig `pp:",omitempty"`
	S3  S3Config  `pp:",omitempty"`

	// auth
	Auth          AuthConfigs   `pp:",omitempty"`
	Auth0         Auth0Config   `pp:",omitempty"`
	Cognito       CognitoConfig `pp:",omitempty"`
	Auth_ISS      string        `pp:",omitempty"`
	Auth_AUD      string        `pp:",omitempty"`
	Auth_ALG      *string       `pp:",omitempty"`
	Auth_TTL      *int          `pp:",omitempty"`
	Auth_ClientID *string       `pp:",omitempty"`
	Auth_JWKSURI  *string       `pp:",omitempty"`

	// system extensions
	Ext_Plugin []string `pp:",omitempty"`

	MockAuth bool `pp:",omitempty"`

	// Health Check Configuration
	HealthCheck HealthCheckConfig `pp:",omitempty"`

	Visualizer VisualizerConfig `pp:",omitempty"`

	// Accounts API Configuration
	AccountsAPI AccountsAPIConfig `pp:",omitempty"`
}

type AccountsAPIConfig struct {
	Host    string `default:"http://localhost:8090"`
	Timeout int    `default:"30"`

	Audience  string `pp:",omitempty"`
	ClientID  string `pp:",omitempty"`
	TokenURL  string `pp:",omitempty"`
	ClientKey string `pp:",omitempty"`
}

type HealthCheckConfig struct {
	Username string `pp:",omitempty"`
	Password string `pp:",omitempty"`
}

type VisualizerConfig struct {
	InternalApi InternalApiConfig `pp:",omitempty"`
	PublicApi   PublicApiConfig   `pp:",omitempty"`

	PublishedGateway PublishedGatewayConfig `pp:",omitempty"`

	// Policy Checker Configuration
	Policy        Policy              `pp:",omitempty"`
	DomainChecker DomainCheckerConfig `pp:",omitempty"`

	CMS CMSConfig `envconfig:"GRPC" pp:",omitempty"`
}

// CMSConfig points at the Re:Earth CMS internal gRPC API. Leaving Endpoint
// empty disables the CMS queries.
type CMSConfig struct {
	Endpoint string `envconfig:"ENDPOINT_CMS" pp:",omitempty"`
	Token    string `envconfig:"TOKEN_CMS" pp:",omitempty"`
	UseTLS   bool   `envconfig:"USE_TLS" pp:",omitempty"`
	Timeout  int    `envconfig:"TIMEOUT_CMS" default:"10" pp:",omitempty"`
}

type Policy struct {
	Checker CheckerConfig
}

type CheckerConfig struct {
	Type     string `default:"permissive"`
	Endpoint string
	Token    string
	Timeout  int `default:"30"`
}

type DomainCheckerConfig struct {
	Type     string `default:"default"`
	Endpoint string
	Token    string
	Timeout  int `default:"30"`
}

type InternalApiConfig struct {
	Active bool   `default:"false" pp:",omitempty"`
	Port   string `default:"50051" pp:",omitempty"`
	Token  string `default:"" pp:",omitempty"`
}

// PublicApiConfig runs the process as the REST API service (/api/v1) only,
// without GraphQL or the web app, so that its traffic is served by its own
// deployment. Set with REEARTH_VISUALIZER_PUBLICAPI_ACTIVE.
//
// That deployment must share the main server's storage and set REEARTH_HOST
// to the main server's host, not its own: project export includes only the
// assets served from the current host, so with its own host every export
// would leave the project's assets out.
type PublicApiConfig struct {
	Active bool `default:"false" pp:",omitempty"`
	// SplitImport picks how project imports are uploaded, as the web app's
	// useProjectSplitImport does: in chunks through this service (true, the
	// default, for a single server) or straight to GCS through a signed URL,
	// whose storage event runs the import on the main service (false, as the
	// hosted service does). Chunked uploads keep their session on one
	// instance, so they must be off behind a multi-instance deployment.
	SplitImport bool `default:"true" pp:",omitempty"`
}

type PublishedGatewayConfig struct {
	Token         string `default:"" pp:",omitempty"`
	PreviousToken string `default:"" pp:",omitempty"`
}

func ReadConfig(debug bool) (*Config, error) {
	// load .env (skip if SKIP_DOTENV is set, e.g., when using docker-compose with env_file)
	if os.Getenv("SKIP_DOTENV") == "" {
		if err := godotenv.Load(".env"); err != nil && !os.IsNotExist(err) {
			return nil, err
		} else if err == nil {
			log.Infof("config: .env loaded")
		}
	}

	var c Config
	err := envconfig.Process(configPrefix, &c)

	// default values
	if debug {
		c.Dev = true
	}

	c.Host = addHTTPScheme(c.Host)
	if c.Host_Web == "" {
		c.Host_Web = c.Host
	} else {
		c.Host_Web = addHTTPScheme(c.Host_Web)
	}

	if c.Host_Web == "" {
		c.Host_Web = c.Host
	}

	return &c, err
}

func (c *Config) Print() string {
	masked := *c
	masked.DB_Users = slices.Clone(c.DB_Users)
	if c.Marketplace.OAuth != nil {
		oauth := *c.Marketplace.OAuth
		masked.Marketplace.OAuth = &oauth
	}
	for _, secret := range masked.secrets() {
		if *secret != "" {
			*secret = "***"
		}
	}
	return pp.Sprint(&masked)
}

func (c *Config) UseMockAuth() bool {
	return c.Dev && c.MockAuth
}

func (c *Config) secrets() []*string {
	s := []*string{
		&c.DB,
		&c.Auth0.ClientSecret,
		&c.SignupSecret,
		&c.HealthCheck.Password,
		&c.Marketplace.Secret,
		&c.SMTP.Password,
		&c.SendGrid.API,
		&c.Cloudflare.APIToken,
		&c.Visualizer.InternalApi.Token,
		&c.Visualizer.PublishedGateway.Token,
		&c.Visualizer.PublishedGateway.PreviousToken,
		&c.Visualizer.Policy.Checker.Token,
		&c.Visualizer.DomainChecker.Token,
		&c.Visualizer.CMS.Token,
		&c.AccountsAPI.ClientKey,
	}
	if c.Marketplace.OAuth != nil {
		s = append(s, &c.Marketplace.OAuth.ClientSecret)
	}
	for i := range c.DB_Users {
		s = append(s, &c.DB_Users[i].URI)
	}
	return s
}

func (c *Config) HostURL() *url.URL {
	u, err := url.Parse(c.Host)
	if err != nil {
		u = nil
	}
	return u
}

func (c *Config) HostWebURL() *url.URL {
	u, err := url.Parse(c.Host_Web)
	if err != nil {
		u = nil
	}
	return u
}

func (c *Config) AuthConfigs() []AuthProvider {
	return []AuthProvider{c.Auth0, c.Cognito}
}

func (c *Config) Auths() (res AuthConfigs) {
	res = lo.FlatMap(c.AuthConfigs(), func(c AuthProvider, _ int) []AuthConfig { return c.Configs() })
	if c.Auth_ISS != "" {
		var aud []string
		if len(c.Auth_AUD) > 0 {
			aud = append(aud, c.Auth_AUD)
		}
		res = append(res, AuthConfig{
			ISS:      c.Auth_ISS,
			AUD:      aud,
			ALG:      c.Auth_ALG,
			TTL:      c.Auth_TTL,
			ClientID: c.Auth_ClientID,
			JWKSURI:  c.Auth_JWKSURI,
		})
	}
	return append(res, c.Auth...)
}

func (c *Config) JWTProviders() (res []appx.JWTProvider) {
	if c.UseMockAuth() {
		return []appx.JWTProvider{
			{
				ISS: "mock_issuer",
				AUD: []string{"mock_audience"},
				ALG: strPtr("RS256"),
				TTL: intPtr(3600),
			},
		}
	}
	return c.Auths().JWTProviders()
}

func (c *Config) AuthForWeb() *AuthConfig {
	if c.UseMockAuth() {
		return &AuthConfig{
			ISS: "mock_issuer",
			AUD: []string{"mock_audience"},
			ALG: strPtr("RS256"),
			TTL: intPtr(3600),
		}
	}

	if ac := c.Auth0.AuthConfigForWeb(); ac != nil {
		return ac
	}
	if c.Auth_ISS != "" {
		var aud []string
		if len(c.Auth_AUD) > 0 {
			aud = append(aud, c.Auth_AUD)
		}
		return &AuthConfig{
			ISS:      c.Auth_ISS,
			AUD:      aud,
			ALG:      c.Auth_ALG,
			TTL:      c.Auth_TTL,
			ClientID: c.Auth_ClientID,
		}
	}
	return nil
}

func (c *Config) WebConfig() map[string]any {
	w := make(map[string]any)
	for k, v := range c.Web {
		w[k] = v
	}
	if m, ok := c.Web_Config.Data.(map[string]any); ok {
		for k, v := range m {
			w[k] = v
		}
	}
	return w
}

func addHTTPScheme(host string) string {
	if host == "" {
		return ""
	}
	if !strings.HasPrefix(host, "https://") && !strings.HasPrefix(host, "http://") {
		host = "http://" + host
	}
	return host
}

func strPtr(s string) *string {
	return &s
}

func intPtr(i int) *int {
	return &i
}
