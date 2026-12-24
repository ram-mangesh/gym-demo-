# Trainzy gym management demo

A complete demo of the gym panel with sample data. Everything works: members, plans, invoices, payments, attendance, classes, staff, messages, exercises and settings. No real payment or email is ever sent.

## Start

You need PHP 8.2 or newer (8.4 is tested) with the extensions `pdo_sqlite`, `gd`, `mbstring` and `dom`. No MySQL, Composer or Node is needed.

```bash
git clone https://github.com/ram-mangesh/gym-demo-.git
cd gym-demo-
./start-demo.sh
```

Open http://127.0.0.1:8020 and click Admin, Staff or Member on the sign-in page.

| Who | Email | Password |
|---|---|---|
| Admin | admin@example.com | password123 |
| Staff | staff@example.com | password123 |
| Member | member@example.com | password123 |

Members see only their profile and account settings on the web.

`./start-demo.sh --reset` deletes all changes and loads the sample data again. `PORT=9000 ./start-demo.sh` uses another port.

On Windows, run it in WSL or Git Bash.

## Good to know

- This is only a demo. The passwords are public, so never put real gym data in it.
- Emails are written to `storage/logs/laravel.log` instead of being sent.
- GitHub only stores this code. To open the demo through a public link, it needs a server that runs PHP.
- `php artisan test --filter=DemoActionsTest` saves something through every main form.

## License and credits

- Based on [Trainzy](https://github.com/ritabala/trainzy-gym-management-software), whose README names the MIT License for the open source edition.
- The exercise drawings in `public/exercise-art` come from [Workout Guide](https://github.com/bryllim/workout-guide) by Bryl Lim, built on pose artwork from [Everkinetic](https://github.com/everkinetic/data). Both are under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), and so are these copies. The paths were taken out of the SVG files into one text file per exercise, with the shapes unchanged.
