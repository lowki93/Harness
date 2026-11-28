# 0012 - Login and sign-up throttling

**Status:** Accepted
**Date:** 2026-11-28

## Context

Email and password log in invites brute force, and open self sign-up without email verification ([0010](0010-accounts-email-password-self-sign-up.md)) invites bulk account creation (D13).

## Decision

| Action | Limit | Block | Message |
|---|---|---|---|
| Log in | 5 failed attempts for one email within 15 minutes | 15 minutes, even with the right password | "Too many attempts, try again later" |
| Sign up | 10 per IP address per hour | until the hour passes | "Too many attempts, try again later" |

Thresholds are product values and can be adjusted later. How they are counted and stored is a planning decision.

## Rationale

A security floor that stops casual guessing and scripted mass sign-up without extra user steps.

## Consequences

- A person can be locked out of their own account for 15 minutes by someone else's failed attempts.
- Users behind a shared IP share the sign-up budget.

## History

| Date | Change |
|---|---|
| 2026-11-28 | Created |
