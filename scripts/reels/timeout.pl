#!/usr/bin/perl
# perl scripts/reels/timeout.pl <seconds> <command...>
#
# Runs a command (headless Claude, for scripts/reels/run.sh) and, past the
# time limit or when this is told to stop (TERM, INT, HUP), stops it and
# everything it started. Claude Code runs each Bash command in a process
# group of its own, so killing Claude's group isn't enough: the whole tree
# of descendants is found first (before an orphan loses its parent), and
# every process group in it is stopped. Later rounds signal only what was
# found in the first one and is still alive, so a reused process id is
# never hit. Exits with the command's code, 142 when it timed out, or 143
# when it was told to stop.
use strict;
use warnings;

my $limit = shift @ARGV or die "usage: timeout.pl <seconds> <command...>\n";
my $pid = fork() // die "fork: $!";
if (!$pid) {
  setpgrp(0, 0);
  exec @ARGV or die "exec: $!";
}

sub tree {
  my @out;
  my @todo = (shift);
  while (@todo) {
    my $p = shift @todo;
    my @kids = grep { /^\d+$/ } split /\s+/, `/usr/bin/pgrep -P $p 2>/dev/null`;
    push @out, @kids;
    push @todo, @kids;
  }
  return @out;
}

sub stop_all {
  my $me = getpgrp(0);
  my @pids = grep { kill 0, $_ } ($pid, tree($pid));
  my %groups;
  for my $p (@pids) {
    my $g = getpgrp($p);
    $groups{$g} = 1 if defined $g && $g > 1 && $g != $me;
  }
  for my $round (1 .. 4) {
    my $sig = $round < 3 ? "TERM" : "KILL";
    my @g = grep { kill 0, -$_ } keys %groups;
    my @p = grep { kill 0, $_ } @pids;
    last unless @g || @p;
    kill $sig, -$_ for @g;
    kill $sig, @p;
    sleep 3;
  }
}

my $stopping = 0;
sub stop_and_exit {
  my $code = shift;
  return if $stopping++;
  alarm 0;
  stop_all();
  exit $code;
}
$SIG{ALRM} = sub { stop_and_exit(142) };
$SIG{$_} = sub { stop_and_exit(143) } for qw(TERM INT HUP);
alarm $limit;
waitpid($pid, 0);
my $code = $? & 127 ? 128 + ($? & 127) : $? >> 8;
alarm 0;
exit $code;
