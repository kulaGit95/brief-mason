import { domainRegistered, site } from '../site.config.mjs';

if (site.url.endsWith('.example')) {
  console.error('Not ready to launch: `url` in site.config.mjs is still the placeholder domain.');
  process.exit(1);
}
if (!domainRegistered) {
  console.error(`Not ready to launch: register ${new URL(site.url).hostname}, then set \`domainRegistered\` to true in site.config.mjs.`);
  process.exit(1);
}
console.log('Launch settings look ready.');
