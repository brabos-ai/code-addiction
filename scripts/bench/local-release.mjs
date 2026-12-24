// local-release.mjs — preload for the benchmark only (node --import). It makes `codeadd install`
// take the release zip the benchmark just built from this checkout, instead of downloading a
// published release. Every other request goes to the network unchanged.
//
// CODEADD_BENCH_ZIP  absolute path of the zip to serve for any
//                    https://github.com/brabos-ai/code-addiction/releases/download/... URL
import fs from 'node:fs';

const zipPath = process.env.CODEADD_BENCH_ZIP;
const RELEASE_ASSET = /^https:\/\/github\.com\/brabos-ai\/code-addiction\/releases\/download\//;

if (zipPath) {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input && input.url;
    if (typeof url === 'string' && RELEASE_ASSET.test(url)) {
      return new Response(fs.readFileSync(zipPath), { status: 200 });
    }
    return realFetch(input, init);
  };
}
