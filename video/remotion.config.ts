import { Config } from '@remotion/cli/config';

Config.setVideoImageFormat('png');
Config.setConcurrency(4);
if (process.env.REMOTION_BROWSER) Config.setBrowserExecutable(process.env.REMOTION_BROWSER);
