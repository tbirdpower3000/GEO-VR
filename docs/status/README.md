# Status pages

Two pages that keep track of GEO-VR's work, written for the owner and readable on a phone:

- `index.html`, the tracker: what needs the owner, each workstream, the roadmap, open pull requests, key links and
  standing decisions.
- `features.html`, the feature map: every feature with one agreed short name, its status (planned, in a pull request,
  on main, tried on the phone), its version and pull requests, and where to find it in the app.

On the site: https://tbirdpower3000.github.io/GEO-VR/docs/status/

How they stay current:

- The "Latest iPhone app build" line at the top is read live from the `iphone-app` release, so it changes the moment
  an app build lands, with no commit.
- The lists are refreshed every 2 hours in the project's "Keep GEO-VR organized" thread. The copies here are updated
  after each new iPhone app build, in a pull request of their own. If a build is newer than a page's lists, the page
  says so.
- "Tried on phone" means a row in REPORTS.md shows the feature working. Versions are the ones in main's merge commits.

No location data goes on either page.
