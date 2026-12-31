## Summary

<!-- Briefly describe what this PR changes and why. -->

## Type of Change

- [ ] Bug fix
- [ ] New feature (Core)
- [ ] Plugin improvement / new opt-in plugin
- [ ] Documentation / chore

## Verification Checklist

- [ ] `cargo test` passes in `backend/` (and affected `daemons/*`) with zero warnings
- [ ] `npm run build` and `npm test` pass in `frontend/`
- [ ] `bash -n deploy/*.sh` passes (if shell scripts were touched)
- [ ] No secrets, `.env`, or personal IPs/domains are included
- [ ] Destructive actions require explicit user confirmation
- [ ] Contributions are licensed under the project's [PolyForm Noncommercial License 1.0.0](LICENSE)
