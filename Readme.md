# dotfiles

My macOS developer setup: zsh, aliases, git, Neovim, Herdr, Zellij, Ghostty, lazygit, mise.

## New Mac

```sh
# 1. Xcode tools and Homebrew
xcode-select --install
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"

# 2. Clone and install everything
git clone https://github.com/lucianghinda/dotfiles.git ~/dotfiles
cd ~/dotfiles
ruby install.rb --all      # Brewfile, Oh My Zsh, Neovim config, links

# 3. Fill in your name and email
$EDITOR ~/.gitconfig.local
```

Run `ruby install.rb --dry-run` first to see what it will change.
Existing files are kept as `<file>.bak-<timestamp>`.

## What goes where

| Repo | Installed to | How |
|---|---|---|
| `zsh/.zshrc`, `zsh/.zprofile` | `~/` | symlink |
| `bash/.bashrc`, `bash/.bash_aliases` | `~/` | symlink |
| `git/.gitconfig`, `git/.gitignore_global` | `~/` | symlink |
| `vim/.vimrc` | `~/` | symlink |
| `ghostty/config` | `~/.config/ghostty/` | symlink |
| `zellij/*.kdl` | `~/.config/zellij/` | symlink |
| `herdr/config.toml` | `~/.config/herdr/` | symlink |
| `herdr-app/` | `~/.config/herdr-app/` | symlink |
| `lazygit/config.yml` | `~/.config/lazygit/` | symlink |
| `mise/config.toml` | `~/.config/mise/` | symlink |
| `scripts/*` | `~/.local/bin/` | symlink |
| Neovim | `~/.config/nvim` | cloned from [neovim-ruby-rails-config](https://github.com/lucianghinda/neovim-ruby-rails-config) |

## Machine-only files (never committed)

- `~/.zshrc.local`: secrets, `DEFAULT_RUBY=ruby-x.y.z`, extra PATH entries
- `~/.bash_aliases.local`: aliases for this machine only
- `~/.gitconfig.local`: git name and email

## Manual steps

- Herdr app: install it. Plugins to install: `annotate`.
- Fonts: Atkinson Hyperlegible (Herdr UI) and Atkynson Mono Nerd Font Propo (Ghostty).
- Ruby: `ruby-install ruby <version>`, then set `DEFAULT_RUBY` in `~/.zshrc.local`.
- Node: `nodenv install 22.15.1 && nodenv global 22.15.1`.

## Secret check

A gitleaks pre-commit hook blocks commits with secrets. `install.rb` turns it on.
The configs are symlinks into this repo, so installers that edit `~/.zshrc` edit the repo.
Run `git status` before each commit.
