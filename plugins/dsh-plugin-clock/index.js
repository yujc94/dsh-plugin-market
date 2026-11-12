/**
 * Host half of the composer clock bundle.
 *
 * The plugin is purely visual: the Client module owns the rendering, so this
 * half registers no Host resource. It exists so the bundle has a package-root
 * plugin whose locale files and icon supply the display metadata that Plugin
 * Manager and Settings read without activating anything.
 */
export function apply() {}
