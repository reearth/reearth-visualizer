package mongodoc

import (
	"testing"
	"time"

	"github.com/reearth/reearth/server/pkg/id"
	"github.com/stretchr/testify/assert"
)

func TestStorytellingDocument_FirstPublishedAt_RoundTrip(t *testing.T) {
	first := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)

	tests := map[string]struct {
		at *time.Time
		by string
	}{
		"set":          {at: &first, by: "publisher"},
		"legacy (nil)": {},
	}

	for name, tt := range tests {
		t.Run(name, func(t *testing.T) {
			doc := StorytellingDocument{
				Id:               id.NewStoryID().String(),
				Property:         id.NewPropertyID().String(),
				Scene:            id.NewSceneID().String(),
				FirstPublishedAt: tt.at,
				FirstPublishedBy: tt.by,
			}

			story, err := doc.Model()
			assert.NoError(t, err)
			assert.Equal(t, tt.at, story.FirstPublishedAt())
			assert.Equal(t, tt.by, story.FirstPublishedBy())

			back, _ := NewStorytelling(story)
			assert.Equal(t, tt.at, back.FirstPublishedAt)
			assert.Equal(t, tt.by, back.FirstPublishedBy)
		})
	}
}
