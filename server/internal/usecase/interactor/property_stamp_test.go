package interactor

import (
	"context"
	"testing"

	accountsID "github.com/reearth/reearth-accounts/server/pkg/id"
	"github.com/reearth/reearth/server/internal/infrastructure/memory"
	"github.com/reearth/reearth/server/internal/usecase"
	"github.com/reearth/reearth/server/internal/usecase/interfaces"
	"github.com/reearth/reearth/server/pkg/id"
	"github.com/reearth/reearth/server/pkg/property"
	"github.com/reearth/reearth/server/pkg/scene"
	"github.com/stretchr/testify/assert"
)

func TestProperty_ListAndFieldOperationsUpdateProjectStamp(t *testing.T) {
	listGroup := property.NewSchemaGroup().ID("list").IsList(true).Fields([]*property.SchemaField{
		property.NewSchemaField().ID("name").Type(property.ValueTypeString).MustBuild(),
	}).MustBuild()
	plainGroup := property.NewSchemaGroup().ID("plain").Fields([]*property.SchemaField{
		property.NewSchemaField().ID("title").Type(property.ValueTypeString).MustBuild(),
	}).MustBuild()

	cases := []struct {
		name string
		run  func(ctx context.Context, uc *Property, p *property.Property, op *usecase.Operator) error
	}{
		{"add item", func(ctx context.Context, uc *Property, p *property.Property, op *usecase.Operator) error {
			index := -1
			_, _, _, err := uc.AddItem(ctx, interfaces.AddPropertyItemParam{
				PropertyID: p.ID(),
				Index:      &index,
				Pointer:    property.PointItemBySchema(listGroup.ID()),
			}, op)
			return err
		}},
		{"move item", func(ctx context.Context, uc *Property, p *property.Property, op *usecase.Operator) error {
			gl := property.ToGroupList(p.ItemBySchema(listGroup.ID()))
			_, _, _, err := uc.MoveItem(ctx, interfaces.MovePropertyItemParam{
				PropertyID: p.ID(),
				Pointer:    property.NewPointer(listGroup.IDRef(), gl.GroupAt(0).IDRef(), nil),
				Index:      1,
			}, op)
			return err
		}},
		{"remove item", func(ctx context.Context, uc *Property, p *property.Property, op *usecase.Operator) error {
			gl := property.ToGroupList(p.ItemBySchema(listGroup.ID()))
			_, err := uc.RemoveItem(ctx, interfaces.RemovePropertyItemParam{
				PropertyID: p.ID(),
				Pointer:    property.NewPointer(listGroup.IDRef(), gl.GroupAt(0).IDRef(), nil),
			}, op)
			return err
		}},
		{"update items", func(ctx context.Context, uc *Property, p *property.Property, op *usecase.Operator) error {
			_, err := uc.UpdateItems(ctx, interfaces.UpdatePropertyItemsParam{
				PropertyID: p.ID(),
				Pointer:    property.PointItemBySchema(listGroup.ID()),
				Operations: []interfaces.UpdatePropertyItemsOperationParam{
					{Operation: interfaces.ListOperationAdd},
				},
			}, op)
			return err
		}},
		{"remove field", func(ctx context.Context, uc *Property, p *property.Property, op *usecase.Operator) error {
			_, err := uc.RemoveField(ctx, interfaces.RemovePropertyFieldParam{
				PropertyID: p.ID(),
				Pointer:    property.PointField(plainGroup.IDRef(), nil, id.PropertyFieldID("title")),
			}, op)
			return err
		}},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			ctx := context.Background()
			mem := memory.New()

			ws := accountsID.NewWorkspaceID()
			pjr, pjid := newTestProjectRepo(ws)
			sc := scene.New().NewID().Workspace(ws).Project(pjid).MustBuild()
			ps := property.NewSchema().ID(id.MustPropertySchemaID("xxx~1.1.1/aa")).
				Groups(property.NewSchemaGroupList([]*property.SchemaGroup{listGroup, plainGroup})).
				MustBuild()

			g1 := property.NewGroup().NewID().SchemaGroup(listGroup.ID()).MustBuild()
			g2 := property.NewGroup().NewID().SchemaGroup(listGroup.ID()).MustBuild()
			gl := property.NewGroupList().NewID().SchemaGroup(listGroup.ID()).Groups([]*property.Group{g1, g2}).MustBuild()
			titleField := property.NewField(id.PropertyFieldID("title")).
				Value(property.OptionalValueFrom(property.ValueTypeString.ValueFrom("x"))).
				MustBuild()
			plain := property.NewGroup().NewID().SchemaGroup(plainGroup.ID()).Fields([]*property.Field{titleField}).MustBuild()
			p := property.New().NewID().Scene(sc.ID()).Schema(ps.ID()).Items([]property.Item{gl, plain}).MustBuild()

			_ = mem.Scene.Save(ctx, sc)
			_ = mem.PropertySchema.Save(ctx, ps)
			_ = mem.Property.Save(ctx, p)

			uc := &Property{
				commonSceneLock:    commonSceneLock{sceneLockRepo: mem.SceneLock},
				propertyRepo:       mem.Property,
				propertySchemaRepo: mem.PropertySchema,
				sceneRepo:          mem.Scene,
				projectRepo:        pjr,
				transaction:        mem.Transaction,
			}
			op := &usecase.Operator{
				ReadableScenes: []id.SceneID{sc.ID()},
				WritableScenes: []id.SceneID{sc.ID()},
			}

			assert.NoError(t, tc.run(ctx, uc, p, op))
			assertProjectStamped(t, pjr, pjid)
		})
	}
}
