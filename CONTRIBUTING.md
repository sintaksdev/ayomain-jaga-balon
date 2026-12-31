# Contributing to Balloon Keep-Up! / Jaga Balon!

Thanks for your interest in contributing! This project is maintained by
**Rendi Eka Putra Suherman**, and contributions are welcome.

## How to contribute

1. **Fork** the repository and create a branch for your change.
2. Make your changes. Keep the existing conventions:
   - Strict TypeScript — `npm run build` must pass with no type errors.
   - Pure logic (pose tracking, game rules, mapping) lives in testable
     modules outside of Phaser scenes; cover new logic with Vitest tests.
   - The game must keep working fully self-hosted: no runtime requests to
     third-party origins (all assets, fonts, and models are vendored).
3. Run the checks before submitting:

   ```sh
   npm test
   npm run build
   ```

4. Open a pull request describing what you changed and why.

## Reporting issues

Open an issue with what you expected, what happened, your browser/OS, and
whether you were playing with the camera or mouse/touch. For pose-tracking
issues, a description of your lighting and seating position helps a lot.

## License and attribution

By contributing, you agree that your contributions are licensed under the
same [MIT License](LICENSE) as the project. Copyright for the project as a
whole remains with Rendi Eka Putra Suherman; the MIT license requires the
copyright notice to be retained in all copies and derivatives, which is how
attribution is preserved — including in forks.
