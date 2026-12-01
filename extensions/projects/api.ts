/** Projects: the extension point through which another extension names projects on a domain of the user's own. */
import { defineApi } from '../../shared/extension-api.ts'

export type NamesService = {
  /**
   * The origin each of `roots` (project folders on this machine) answers on under the user's own `domain`, such as
   * `https://my-app.laptop.example.com`; a root left out keeps its tailnet link. Undefined while nothing is named.
   */
  names(roots: string[]): Promise<{ domain: string; origins: Record<string, string> } | undefined>
}
/**
 * The extension point the rail and the picker ask for each project's own name. A page opened under `domain` links each
 * named project to its origin there; a user extension that keeps the name map provides it.
 */
export const Names = defineApi<NamesService>()('projects.names')
