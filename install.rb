#!/usr/bin/env ruby
# Installs these dotfiles into $HOME. Safe to run many times.
#
#   ruby install.rb             # link config files
#   ruby install.rb --all       # also: Oh My Zsh, Brewfile, Neovim config
#   ruby install.rb --dry-run   # show what would happen
#
# Existing files are moved to <file>.bak-<timestamp> before linking.
# Works with the macOS system Ruby (no gems).

require "fileutils"

REPO = File.expand_path(__dir__)
HOME = Dir.home
CONFIG = File.join(HOME, ".config")
# Remote code is pinned to a known commit. Update the commit on purpose, after review.
NVIM_REPO = "https://github.com/lucianghinda/neovim-ruby-rails-config.git"
NVIM_COMMIT = "995d446a0d676b75afedd547bc1f529e928b94c4"
OMZ_REPO = "https://github.com/ohmyzsh/ohmyzsh.git"
OMZ_COMMIT = "abfce729ab56543b976b08ef34a54b3dc57601a4"
STAMP = Time.now.strftime("%Y%m%d%H%M%S")

DRY_RUN = ARGV.include?("--dry-run")
ALL = ARGV.include?("--all")

# repo path => target path. Symlinked.
LINKS = {
  "zsh/.zshrc" => "~/.zshrc",
  "zsh/.zprofile" => "~/.zprofile",
  "bash/.bashrc" => "~/.bashrc",
  "bash/.bash_aliases" => "~/.bash_aliases",
  "git/.gitconfig" => "~/.gitconfig",
  "git/.gitignore_global" => "~/.gitignore_global",
  "vim/.vimrc" => "~/.vimrc",
  "ghostty/config" => "~/.config/ghostty/config",
  "herdr/config.toml" => "~/.config/herdr/config.toml",
  "lazygit/config.yml" => "~/.config/lazygit/config.yml",
  "mise/config.toml" => "~/.config/mise/config.toml",
  "scripts/codehere" => "~/.local/bin/codehere",
  "scripts/review-repo" => "~/.local/bin/review-repo"
}

Dir.glob("zellij/*.kdl", base: REPO).each do |file|
  LINKS[file] = "~/.config/zellij/#{File.basename(file)}"
end

# Herdr app files. The app follows the link when it saves (tested), so linking is safe.
Dir.glob("herdr-app/**/*", base: REPO).each do |file|
  LINKS[file] = "~/.config/#{file}" if File.file?(File.join(REPO, file))
end

# Files the user fills in by hand. Created empty if missing.
LOCAL_FILES = {
  "~/.zshrc.local" => "# Machine-only zsh settings and secrets. Not in git.\n# DEFAULT_RUBY=ruby-3.4.7\n",
  "~/.bash_aliases.local" => "# Machine-only aliases. Not in git.\n",
  "~/.gitconfig.local" => "[user]\n  name = \n  email = \n"
}

def say(message)
  puts(DRY_RUN ? "[dry-run] #{message}" : message)
end

def run(*cmd)
  say("run: #{cmd.join(' ')}")
  return if DRY_RUN

  system(*cmd) || warn("  failed: #{cmd.join(' ')}")
end

def backup(target)
  return unless File.exist?(target) || File.symlink?(target)

  say("backup: #{target} -> #{target}.bak-#{STAMP}")
  FileUtils.mv(target, "#{target}.bak-#{STAMP}") unless DRY_RUN
end

def link(source, target)
  if File.symlink?(target) && File.readlink(target) == source
    puts "ok: #{target}"
    return
  end

  backup(target)
  say("link: #{target} -> #{source}")
  return if DRY_RUN

  FileUtils.mkdir_p(File.dirname(target))
  File.symlink(source, target)
end

def create_local(target, content)
  return if File.exist?(target)

  say("create: #{target} (edit it by hand)")
  return if DRY_RUN

  File.write(target, content)
  File.chmod(0o600, target)
end

def clone_pinned(repo, commit, target)
  run("git", "clone", "--quiet", repo, target)
  # Stay on the default branch, moved back to the pinned commit
  run("git", "-C", target, "reset", "--quiet", "--hard", commit)
end

def install_oh_my_zsh
  target = File.join(HOME, ".oh-my-zsh")
  if Dir.exist?(target)
    puts "ok: Oh My Zsh"
    return
  end
  clone_pinned(OMZ_REPO, OMZ_COMMIT, target)
end

def install_brewfile
  unless system("command -v brew >/dev/null")
    warn "Homebrew is missing. Install it first: https://brew.sh"
    return
  end
  run("brew", "bundle", "--file=#{File.join(REPO, 'Brewfile')}")
end

def install_nvim
  target = File.join(CONFIG, "nvim")
  if Dir.exist?(target)
    puts "ok: #{target}"
    return
  end
  clone_pinned(NVIM_REPO, NVIM_COMMIT, target)
end

def enable_secret_hook
  run("git", "-C", REPO, "config", "core.hooksPath", ".githooks")
end

enable_secret_hook

if ALL
  install_brewfile
  install_oh_my_zsh
  install_nvim
end

LINKS.each { |source, target| link(File.join(REPO, source), File.expand_path(target)) }
LOCAL_FILES.each { |target, content| create_local(File.expand_path(target), content) }

puts "\nDone. Next: fill in ~/.gitconfig.local, then open a new terminal."
