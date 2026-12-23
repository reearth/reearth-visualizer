package interactor

import (
	"net/url"
	"testing"

	"github.com/reearth/reearth/server/internal/usecase/interfaces"
	"github.com/reearth/reearth/server/pkg/id"
	"github.com/samber/lo"
	"github.com/stretchr/testify/assert"
)

func TestIsStarOnlyUpdate(t *testing.T) {
	pid := id.NewProjectID()
	u, _ := url.Parse("https://example.com/a.png")

	tests := []struct {
		name string
		p    interfaces.UpdateProjectParam
		want bool
	}{
		{"star only", interfaces.UpdateProjectParam{ID: pid, Starred: lo.ToPtr(true)}, true},
		{"unstar only", interfaces.UpdateProjectParam{ID: pid, Starred: lo.ToPtr(false)}, true},
		{"star with name", interfaces.UpdateProjectParam{ID: pid, Starred: lo.ToPtr(true), Name: lo.ToPtr("n")}, false},
		{"star with image", interfaces.UpdateProjectParam{ID: pid, Starred: lo.ToPtr(true), ImageURL: u}, false},
		{"star with delete image flag", interfaces.UpdateProjectParam{ID: pid, Starred: lo.ToPtr(true), DeleteImageURL: true}, false},
		{"star with visibility", interfaces.UpdateProjectParam{ID: pid, Starred: lo.ToPtr(true), Visibility: lo.ToPtr("public")}, false},
		{"name only", interfaces.UpdateProjectParam{ID: pid, Name: lo.ToPtr("n")}, false},
		{"nothing", interfaces.UpdateProjectParam{ID: pid}, false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			assert.Equal(t, tt.want, isStarOnlyUpdate(tt.p))
		})
	}
}
