# Ideas: Making JobPilot More Useful for Job Seekers

Ordered roughly by impact relative to effort.

## Higher reply rates
1. **Follow-up sequences.** Draft a polite follow-up in the same Gmail thread after 4–5 days with no reply, and a final one at 10 days. Most replies come from follow-ups.
2. **Warm paths first.** Before cold outreach, look for alumni (same college), ex-colleagues (same past companies) or shared communities, and suggest a referral ask instead.
3. **Send-time suggestion.** Show "best time to send" per recipient timezone, using Gmail's native scheduled send when the user clicks.
4. **A/B subject lines.** Track which styles get replies (Phase 6 reply tracking) and learn the user's best-performing tone.
5. **Hiring-signal boost.** Rank jobs higher when the company recently raised funding, is hiring fast, or the post is under 72 hours old.

## Better applications
6. **Cover letter + "Why us" answers** generated from the company research, ready for application forms.
7. **Skill-gap coach.** Track missing skills across matched jobs and suggest a short learning plan ("8 of your top 20 jobs ask for Kubernetes").
8. **Resume score dashboard.** ATS score, impact-verb usage, quantified bullets, and before/after per variant.
9. **LinkedIn profile optimiser.** Headline, About and skills rewritten for target roles (the user copies them in, since we can't write to the profile via the API).
10. **Personal-brand autopilot.** Draft 2 LinkedIn posts a week in the user's voice about their field, to build credibility with the people they're emailing.

## Interview stage
11. **Interview prep pack** per job when a reply comes in: likely questions, company talking points, STAR stories mapped from the resume, and questions to ask.
12. **Calendar integration.** Detect interview invites in Gmail and add prep reminders.
13. **Salary insights.** Ranges per role and location, plus a negotiation script at offer stage.

## Automation & control
14. **Approval modes.** "Review every draft" vs. "Trust mode" (drafts straight to Gmail) vs. "Weekly batch".
15. **Company watchlist.** Get alerted when a dream company posts a matching role, and run the pipeline immediately.
16. **Duplicate and spam guard.** Never contact the same person twice within 90 days, respect "do not contact", and cap emails per company.
17. **Explainable runs.** Every draft has a "Why this person / why this email" panel.

## Platform reach
18. **Chrome extension.** On any job page, click "Run JobPilot on this job". This covers sources without APIs (including Naukri and LinkedIn job pages the user is viewing) legitimately, because the user is the one browsing.
19. **JobPilot MCP server for Claude Desktop/Claude.ai.** Power users can drive JobPilot from their own Claude.
20. **WhatsApp/Telegram digest.** A morning message: "7 drafts ready, tap to review."
21. **Mobile PWA** for reviewing and sending drafts on the go.

## Business model suggestions
- **Free:** 3 pipelines/week, manual trigger
- **Pro:** daily Autopilot with N = 10, follow-ups, tracker
- **Power:** N = 25, interview packs, priority runs
- The user brings their own Apollo key, which keeps your costs predictable. A pooled-credits add-on could come later.
