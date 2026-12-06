const { withProjectBuildGradle } = require('expo/config-plugins');

const FIREBASE_BOM_VERSION = '34.19.0';
const MARKER = '// @personal-tracker/firebase-bom-override';

/**
 * Pins Android Firebase BoM to 34.19.0 so firebase-auth remains compatible with
 * Expo SDK 58's bundled Kotlin 2.2 compiler (BoM 35+ compiles firebase-auth with Kotlin 2.4 metadata).
 */
module.exports = function withFirebaseBom(config) {
  return withProjectBuildGradle(config, (modConfig) => {
    if (!modConfig.modResults.contents.includes(MARKER)) {
      modConfig.modResults.contents += `
${MARKER}
ext {
  set('react-native', [
    versions: [
      firebase: [
        bom: '${FIREBASE_BOM_VERSION}',
      ],
    ],
  ])
}
`;
    }
    return modConfig;
  });
};
