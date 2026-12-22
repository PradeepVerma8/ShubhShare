# Rollback

The local branch design-backup-35f8905 points to the clean pre-redesign revision 35f890521e31fbc7529074e366b9406e922076cc.

To inspect that version without disturbing current edits, run the following from the project root.

```powershell
git worktree add --detach ../shubh-before-design design-backup-35f8905
```

For a selective rollback, save any later work first. Restore only the paths listed under Changed files in DESIGN_UPDATE_SUMMARY.md from that branch with git restore --source=design-backup-35f8905 -- followed by the paths. The new images and test are unreferenced after restoration and can be archived separately. Keep credentials, uploads, event storage and databases in place. If deployed, republish the previous application and static bundle together, restart the service and check the homepage, transfer and sign-in.
