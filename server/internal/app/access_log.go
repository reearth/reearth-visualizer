package app

import (
	"context"

	"github.com/99designs/gqlgen/graphql"
	"github.com/reearth/reearth/server/internal/adapter"
	"github.com/reearth/reearthx/log"
)

const accessLogMessage = "visualizer_access"

func accessLogger() graphql.OperationMiddleware {
	return func(ctx context.Context, next graphql.OperationHandler) graphql.ResponseHandler {
		if fields := accessLogFields(ctx); fields != nil {
			log.GetLoggerFromContextOrDefault(ctx).WithCaller(false).Infow(accessLogMessage, fields...)
		}
		return next(ctx)
	}
}

func accessLogFields(ctx context.Context) []any {
	u := adapter.User(ctx)
	if u == nil || !graphql.HasOperationContext(ctx) {
		return nil
	}
	opCtx := graphql.GetOperationContext(ctx)
	if opCtx == nil || opCtx.Operation == nil {
		return nil
	}

	fields := []any{
		"user_id", u.ID().String(),
		"operation_name", opCtx.OperationName,
		"operation_type", string(opCtx.Operation.Operation),
	}
	for _, f := range accessLogIDFields {
		if v := idFromVariables(opCtx.Variables, f.variable); v != "" {
			fields = append(fields, f.field, v)
		}
	}
	return fields
}

var accessLogIDFields = []struct {
	variable string
	field    string
}{
	{"workspaceId", "workspace_id"},
	{"projectId", "project_id"},
	{"sceneId", "scene_id"},
}

func idFromVariables(vars map[string]any, key string) string {
	if v, ok := vars[key].(string); ok {
		return v
	}
	for _, v := range vars {
		if input, ok := v.(map[string]any); ok {
			if id, ok := input[key].(string); ok {
				return id
			}
		}
	}
	return ""
}
