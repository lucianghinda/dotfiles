# Public zsh config. Machine-only settings and secrets go in ~/.zshrc.local (not in git).

export ZSH="$HOME/.oh-my-zsh"
ZSH_THEME="arrow"
plugins=(git poetry)

[ -f "$ZSH/oh-my-zsh.sh" ] && source "$ZSH/oh-my-zsh.sh"

export XDG_CONFIG_HOME="$HOME/.config"
export EDITOR=nvim
export OBJC_DISABLE_INITIALIZE_FORK_SAFETY=YES
export NOTES_FOLDER="${NOTES_FOLDER:-$HOME/notes}"

# PATH
export PATH="$HOME/.local/bin:$HOME/.cargo/bin:$HOME/.bun/bin:$PATH"

# Aliases
[ -f ~/.bash_aliases ] && source ~/.bash_aliases
alias .bruno="open -a /Applications/Bruno.app"
alias .iawrite='open -a "/Applications/iA Writer.app"'

# Tools (each one only if installed)
command -v direnv   >/dev/null && eval "$(direnv hook zsh)"
command -v nodenv   >/dev/null && eval "$(nodenv init -)"
command -v starship >/dev/null && eval "$(starship init zsh)"
[ -f ~/.fzf.zsh ] && source ~/.fzf.zsh
[ -f ~/.iterm2_shell_integration.zsh ] && source ~/.iterm2_shell_integration.zsh

# Ruby: chruby + auto-switch on .ruby-version
if command -v brew >/dev/null; then
  CHRUBY_DIR="$(brew --prefix)/opt/chruby/share/chruby"
  if [ -f "$CHRUBY_DIR/chruby.sh" ]; then
    source "$CHRUBY_DIR/chruby.sh"
    source "$CHRUBY_DIR/auto.sh"
    chpwd_functions+=(chruby_auto)
  fi
fi

# Machine-only settings: DEFAULT_RUBY, extra PATH entries
[ -f ~/.zshrc.local ] && source ~/.zshrc.local

# Machine-only settings: DEFAULT_RUBY, extra PATH entries
[ -f ~/.zshrc.secrets.local ] && source ~/.zshrc.secrets.local

# Default Ruby (set DEFAULT_RUBY=ruby-x.y.z in ~/.zshrc.local)
[ -n "$DEFAULT_RUBY" ] && typeset -f chruby >/dev/null && chruby "$DEFAULT_RUBY"
