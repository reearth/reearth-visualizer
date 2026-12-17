package mongodoc

import (
	"net/url"
	"time"

	accountsID "github.com/reearth/reearth-accounts/server/pkg/id"
	"github.com/reearth/reearth/server/pkg/id"
	"github.com/reearth/reearth/server/pkg/project"
	"github.com/reearth/reearth/server/pkg/visualizer"
	"golang.org/x/exp/slices"
)

type ProjectDocument struct {
	ID           string
	Workspace    string
	Name         string
	Description  string
	ImageURL     string
	UpdatedAt    time.Time
	CreatedBy    string
	UpdatedBy    string
	Visualizer   string
	Archived     bool
	CoreSupport  bool
	Starred      bool
	Deleted      bool
	Visibility   string
	ProjectAlias string
	// publishment
	Alias             string
	PublishmentStatus string
	PublishedAt       time.Time
	FirstPublishedAt  *time.Time
	FirstPublishedBy  string
	PublicTitle       string
	PublicDescription string
	PublicImage       string
	PublicIconImage   string
	PublicNoIndex     bool
	IsBasicAuthActive bool
	BasicAuthUsername string
	BasicAuthPassword string
	EnableGA          bool
	TrackingID        string
}

type ProjectConsumer = Consumer[*ProjectDocument, *project.Project]

func NewProjectConsumer(workspaces []accountsID.WorkspaceID) *ProjectConsumer {
	return NewConsumer[*ProjectDocument, *project.Project](func(a *project.Project) bool {
		return workspaces == nil || slices.Contains(workspaces, a.Workspace())
	})
}

func NewProject(p *project.Project) (*ProjectDocument, string) {
	pid := p.ID().String()

	imageURL := ""
	if u := p.ImageURL(); u != nil {
		imageURL = u.String()
	}

	return &ProjectDocument{
		ID:           pid,
		Workspace:    p.Workspace().String(),
		Name:         p.Name(),
		Description:  p.Description(),
		ImageURL:     imageURL,
		UpdatedAt:    p.UpdatedAt(),
		CreatedBy:    p.CreatedBy(),
		UpdatedBy:    p.UpdatedBy(),
		Visualizer:   string(p.Visualizer()),
		Archived:     p.IsArchived(),
		CoreSupport:  p.CoreSupport(),
		Starred:      p.Starred(),
		Deleted:      p.IsDeleted(),
		Visibility:   p.Visibility(),
		ProjectAlias: p.ProjectAlias(),
		// publishment
		Alias:             p.Alias(),
		PublishmentStatus: string(p.PublishmentStatus()),
		PublishedAt:       p.PublishedAt(),
		FirstPublishedAt:  p.FirstPublishedAt(),
		FirstPublishedBy:  p.FirstPublishedBy(),
		PublicTitle:       p.PublicTitle(),
		PublicDescription: p.PublicDescription(),
		PublicImage:       p.PublicImage(),
		PublicIconImage:   p.PublicIconImage(),
		PublicNoIndex:     p.PublicNoIndex(),
		IsBasicAuthActive: p.IsBasicAuthActive(),
		BasicAuthUsername: p.BasicAuthUsername(),
		BasicAuthPassword: p.BasicAuthPassword(),
		EnableGA:          p.EnableGA(),
		TrackingID:        p.TrackingID(),
	}, pid
}

func (d *ProjectDocument) Model() (*project.Project, error) {
	pid, err := id.ProjectIDFrom(d.ID)
	if err != nil {
		return nil, err
	}
	tid, err := accountsID.WorkspaceIDFrom(d.Workspace)
	if err != nil {
		return nil, err
	}

	// scene, err := id.SceneIDFrom(d.Scene)
	// if err != nil {
	// 	return nil, err
	// }

	var imageURL *url.URL
	if d.ImageURL != "" {
		if imageURL, err = url.Parse(d.ImageURL); err != nil {
			imageURL = nil
		}
	}

	p, err := project.New().
		ID(pid).
		Workspace(tid).
		Name(d.Name).
		Description(d.Description).
		ImageURL(imageURL).
		UpdatedAt(d.UpdatedAt).
		CreatedBy(d.CreatedBy).
		UpdatedBy(d.UpdatedBy).
		Visualizer(visualizer.Visualizer(d.Visualizer)).
		IsArchived(d.Archived).
		CoreSupport(d.CoreSupport).
		Starred(d.Starred).
		Deleted(d.Deleted).
		Visibility(project.Visibility(d.Visibility)).
		ProjectAlias(d.ProjectAlias).
		// publishment
		Alias(d.Alias).
		PublishmentStatus(project.PublishmentStatus(d.PublishmentStatus)).
		PublishedAt(d.PublishedAt).
		FirstPublishedAt(d.FirstPublishedAt).
		FirstPublishedBy(d.FirstPublishedBy).
		PublicTitle(d.PublicTitle).
		PublicDescription(d.PublicDescription).
		PublicImage(d.PublicImage).
		PublicIconImage(d.PublicIconImage).
		PublicNoIndex(d.PublicNoIndex).
		IsBasicAuthActive(d.IsBasicAuthActive).
		BasicAuthUsername(d.BasicAuthUsername).
		BasicAuthPassword(d.BasicAuthPassword).
		EnableGA(d.EnableGA).
		TrackingID(d.TrackingID).
		Build()
	if err != nil {
		return nil, err
	}

	return p, nil
}
