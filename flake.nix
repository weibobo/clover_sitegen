{
  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixpkgs-unstable";
    utils.url = "github:numtide/flake-utils";
  };
  outputs =
    inputs:
    inputs.utils.lib.eachDefaultSystem (
      system: with inputs.nixpkgs.legacyPackages.${system}; {
        devShells.default = pkgs.mkShell {
          buildInputs = [
            # clover sitegen v3
            pkgs.nodejs_24 # runtime
            pkgs.deno # formatter
            pkgs.python3 # for font subsetting

            # paperclover.net
            pkgs.exiftool
            pkgs.ffmpeg-full
            pkgs.rsync
          ];
        };
        devShells.min = pkgs.mkShell {
          buildInputs = [
            pkgs.nodejs_24 # runtime
            pkgs.deno # formatter
            pkgs.rsync
          ];
        };
      }
    );
}
