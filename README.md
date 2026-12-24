# Trainzy gym demo

A complete demo of the Trainzy gym management web app, made with React only. There is no login, no server and no database. Everything you add or change stays in your own browser.

## Start it

```bash
npm install
npm run dev
```

`npm run build` writes the finished site to `dist`. `npm test` runs the tests of the rules (money, memberships, attendance, reports).

## Put it on Netlify

`netlify.toml` already holds the settings:

| Setting | Value |
|---|---|
| Build command | `npm run build` |
| Publish directory | `dist` |

## Use it

- **View as** at the top changes the role: Admin, Staff, Member, or a role you made under Role Management. The menu follows the permissions of the role.
- **Reset demo data** in the account menu loads the sample data again.

## What is inside

Dashboard, services, exercise library, activity classes and their schedule, staff schedule, membership plans, user memberships, members (plan, classes, body measurements, photos, documents), staff, invoices and payments with PDF files, membership and revenue reports with CSV export, roles and permissions, messages, attendance with a QR scanner, QR codes, and all settings.

## Limits of the demo

- No email, message or payment leaves the browser.
- The data is only in the browser where it was entered. Another device shows the sample data.
- Documents can have up to 500 KB, because a browser keeps only about 5 MB.
- The camera scanner needs HTTPS or localhost. A picture of a QR code can be read as well.
- Do not enter data of real people.

## Credits

- Design and features follow [Trainzy](https://github.com/ritabala/trainzy-gym-management-software), which its README puts under the MIT licence.
- Exercise drawings: [Workout Guide](https://github.com/bryllim/workout-guide) by Bryl Lim, based on Everkinetic, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Changes: the paths were taken out of the SVG files into one text file per exercise. The shapes are the same.
- QR scanner: [html5-qrcode](https://github.com/mebjas/html5-qrcode), Apache License 2.0.
