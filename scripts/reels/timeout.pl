#!/usr/bin/perl
# perl scripts/reels/timeout.pl <seconds> <command...>
#
# Runs a command (headless Claude, for scripts/reels/run.sh) and, past the
# time limit, stops it and everything it started. Claude Code runs each
# Bash command in a process group of its own, so killing Claude's group
# isn't enough: the whole tree of descendants is found first and every
# process group in it is stopped (TERM, then KILL), until none is left.
# Exits with the command's code, or 142 when it was stopped.
use strict;
use warnings;
use POSIX ();

my $limit = shift @ARGV or die "usage: timeout.pl <seconds> <command...>\n";
my $pid = fork() // die "fork: $!";
if (!$pid) {
  setpgrp(0, 0);
  exec @ARGV or die "exec: $!";
}

# Every descendant of a process, found before anything is killed (an
# orphan's parent becomes launchd and the trail is lost).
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
  my %seen;
  for my $round (1 .. 5) {
    my @all = grep { kill 0, $_ } ($pid, tree($pid), keys %seen);
    last unless @all;
    $seen{$_} = 1 for @all;
    my $sig = $round < 3 ? "TERM" : "KILL";
    my %groups;
    for my $p (@all) {
      my $g = getpgrp($p);
      $groups{$g} = 1 if defined $g && $g > 1 && $g != getpgrp(0);
    }
    kill $sig, -$_ for keys %groups;
    kill $sig, @all;
    sleep 3;
  }
}

$SIG{ALRM} = sub { stop_all(); exit 142; };
alarm $limit;
waitpid($pid, 0);
my $code = $? & 127 ? 128 + ($? & 127) : $? >> 8;
alarm 0;
exit $code;
