// Host half of dsh-model-browser — intentionally a no-op.
//
// The whole feature runs client-side against the public `modelDirectories`
// service (provided by the built-in model-selection plugin). The host entry
// only exists so the bundle has a loadable main; it registers nothing.

export const name = 'model-browser'

export function apply() {
  // no host-side behavior
}
