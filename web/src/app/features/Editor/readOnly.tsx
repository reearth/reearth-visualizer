import { createContext, useContext } from "react";

/**
 * True when the signed-in user is a Reader in the project's workspace. The
 * editor then becomes view-only: controls that change the project are
 * disabled and explain why in a tooltip.
 */
export const EditorReadOnlyContext = createContext(false);

export const useEditorReadOnly = () => useContext(EditorReadOnlyContext);
