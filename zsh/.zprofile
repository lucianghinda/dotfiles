if [[ $(arch) == "i386" ]]; then
  HOMEBREW_PREFIX=/usr/local
  echo "\033[0;31mYour terminal is using Rosetta!\033[0m"
else
  HOMEBREW_PREFIX=/opt/homebrew
fi

[ -x "$HOMEBREW_PREFIX/bin/brew" ] && eval "$("$HOMEBREW_PREFIX/bin/brew" shellenv)"

# OrbStack command-line tools (if installed)
source ~/.orbstack/shell/init.zsh 2>/dev/null || :

export PATH="$HOME/.local/bin:$PATH"
