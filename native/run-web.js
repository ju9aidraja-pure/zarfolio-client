// starts the Expo web preview of the native app (used by .claude/launch.json)
const root = __dirname + '/zarfolio-app';
process.chdir(root);
process.argv = [process.argv[0], root + '/node_modules/expo/bin/cli', 'start', '--web', '--port', '8090'];
require(root + '/node_modules/expo/bin/cli');
