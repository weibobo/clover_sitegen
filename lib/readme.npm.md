```sh
# alias install "@paperclover/lib" as "@clo/lib"
npm install @clo/lib@npm:@paperclover/lib
```

the distribution on npm is transpiled with JSDoc annotations instead of
publishing the source code directly. this is done because
[Node.js does not plan to support TypeScript within `node_modules`](https://github.com/nodejs/node/issues/57215),
which is extremely sad to see.
