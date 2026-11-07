import {db} from './p02-test-client.mjs';
if(process.env.P04_SCREEN_PREVIEW!=='enabled'||process.env.P02_TEST_DATABASE!=='leaders_validation_p04_preview')throw Error('Fixed local validation database only');
// Large historical JSON snapshots can exceed MySQL's small sort buffer.
// This setting belongs only to the disposable test connection, never GLOBAL/config files.
for(const file of ['verify-p06-values.mts','verify-p07-block-time.mts','verify-p08-journey-time.mts']){
 await db.$executeRawUnsafe('SET SESSION sort_buffer_size = 33554432');
 console.log('Local native regression:',file);
 // Each existing script disconnects its test client; the next iteration reconnects.
 await import('./'+file);
}
