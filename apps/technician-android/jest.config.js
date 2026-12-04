module.exports = {
  preset: '@react-native/jest-preset',
  transformIgnorePatterns: [
    'node_modules/(?!(.pnpm/.*?/node_modules/)?(react-native|@react-native|@react-native-community|react-native-safe-area-context|@lcw/shared)/)',
  ],
};
