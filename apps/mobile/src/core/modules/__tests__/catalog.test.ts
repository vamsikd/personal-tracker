import { KNOWN_MODULES, MODULE_CATALOG, MODULE_LABELS } from '../catalog';

describe('module catalog single source of truth', () => {
  it('defines catalog metadata and labels for every known module key', () => {
    expect(Object.keys(MODULE_CATALOG).sort()).toEqual([...KNOWN_MODULES].sort());
    expect(Object.keys(MODULE_LABELS).sort()).toEqual([...KNOWN_MODULES].sort());

    for (const key of KNOWN_MODULES) {
      expect(MODULE_CATALOG[key].key).toBe(key);
      expect(MODULE_CATALOG[key].title.length).toBeGreaterThan(0);
      expect(MODULE_CATALOG[key].subtitle.length).toBeGreaterThan(0);
      expect(MODULE_LABELS[key]).toBe(MODULE_CATALOG[key].title);
    }
  });
});
