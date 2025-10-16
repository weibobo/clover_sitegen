# this is an example dockerfile. paper clover does not use this currently.
from node:24 as builder

run apt install -y git

workdir /tmp/builder
copy package*.json ./
run npm ci
copy . ./
run node run generate
run npm prune --production && cp -r .clover/o /app && cp -r node_modules /app/

from node:24 as runtime

workdir /app
copy --from=builder /app/ ./

env PORT=80

cmd ["node", "--enable-source-maps", "/app/backend.js"]
