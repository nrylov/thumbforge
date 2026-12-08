import type { Release, ReleaseAsset, Variant } from './model';
import { variants } from './model';

export function compatibleAsset(
  release: Release,
  variant: Variant,
  interfaceVersion?: number,
): ReleaseAsset | undefined {
  const flavor = variants.find((v) => v.id === variant)?.flavor;
  if (!flavor) return;
  const files = release.metadata.filter(
    (r) =>
      !r.nolib &&
      r.metadata.some(
        (m) =>
          m.flavor === flavor &&
          (interfaceVersion === undefined || m.interface === interfaceVersion),
      ),
  );
  // Never guess compatibility from an unqualified ZIP filename.
  return release.assets.find(
    (a) => a.name.endsWith('.zip') && files.some((f) => f.filename === a.name),
  );
}
