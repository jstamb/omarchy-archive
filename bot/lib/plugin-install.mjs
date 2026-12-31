/** Do not keep offering a copy button after the marketplace withdraws it. */
export function withdrawnInstall(plugin) {
  if (plugin.sourceType !== 'community' || plugin.installAvailable !== false) return null;
  const hint = plugin.status === 'Manual setup'
    ? 'Manual setup required. Read the prerequisites on the marketplace listing.'
    : plugin.status === 'Compatibility failed'
      ? 'The marketplace reports a compatibility problem. Check the listing before installing.'
      : 'No current install command. Check the marketplace listing for status.';
  return { type: 'plugin-add', command: null, hint };
}
