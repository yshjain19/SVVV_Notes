# SVVV_Notes

An independent, student-built notes sharing platform for the SVVV CSE community. It uses Express, EJS, MongoDB, Passport Local Mongoose, Multer, and Cloudinary in a clean MVC architecture.

## Help build the AI study tools

Students can already [share and request notes](https://svvv-notes.onrender.com/). We’re looking for contributors to build two new features. **Both are proposals. You can start either one without a paid API key.**

| Pick a feature | First pull request |
| --- | --- |
| [#8 · Chat with AI](https://github.com/yshjain19/SVVV_Notes/issues/8) | Build a chat page with a sample PDF, follow-up questions and saved threads using a fake assistant. The next step is answers with page citations. |
| [#7 · Find matching notes](https://github.com/yshjain19/SVVV_Notes/issues/7) | Show relevant PDFs before a student posts a request. Start with sample notes and keep their draft intact. Then add multilingual ranking. |

Comment on the issue with the part you want to take. Follow the [local setup](#run-locally), then [open a pull request](#contributing) against `main` with a short demo and test instructions. Use `Refs #8` or `Refs #7` for a partial contribution. Please use sample data and keep credentials out of your branch.

[Browse all issues looking for contributors](https://github.com/yshjain19/SVVV_Notes/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22help%20wanted%22)

## Project structure

- `app.js` configures Express, Atlas, sessions, Passport, shared view data, and global error handling.
- `models/` defines the MongoDB User and Note data shapes.
- `controllers/` contains page and database actions; `routes/` only maps URLs to those actions.
- `middleware/` holds reusable authentication and ownership checks.
- `config/cloudinary.js` configures direct PDF uploads to Cloudinary.
- `config/mail.js` handles welcome email delivery using the urBackend Transactional Mail API.
- `views/` holds server-rendered EJS templates; `public/` contains browser CSS and JavaScript.

## Run locally

1. Create a free MongoDB Atlas cluster. In Atlas, add your current IP address under **Network Access** and create a database user under **Database Access**.
2. Copy `.env.example` to `.env`, then replace the `MONGODB_URI` placeholder with Atlas's Node.js connection string. URL-encode any reserved characters in your password, such as `@` or `#`.
3. Add a session secret and Cloudinary credentials.
4. (Optional) Create a project on the [urBackend Dashboard](https://urbackend.bitbros.in/dashboard), copy your **Secret Key**, and set it as `URBACKEND_API_KEY` in `.env` to enable automatic welcome emails on signup.
5. Install dependencies: `npm install`
6. Start the server: `npm run dev`
7. Visit `http://localhost:3000`

Cloudinary is configured for PDF uploads (`raw` resource type). This project is independent and is not an official SVVV website.

## Test note requests

Run `npm test` for the core checks and rendered request pages. For the two-student workflow, start MongoDB on `127.0.0.1:27017` and run `npm run test:requests`. The integration tests use a unique temporary database, fake email delivery and a simulated file upload. They remove only their own test database on completion.

## Email announcements

Ordinary deployments send no announcement. To announce a student-facing feature on Render, put a short English title and one action per line in `config/announcement.json`. Leave it as `{}` for routine fixes. Example for a future announcement

```json
{
  "title": "Use an existing PDF to complete a note request",
  "message": "Open your request and review the suggested PDFs.\nSelect Use this note next to the PDF you want.\nConfirm your choice to complete the request without uploading another copy.",
  "url": "https://svvv-notes.onrender.com/requests",
  "buttonText": "View requests"
}
```

The deployment and `npm run email:feature-update -- --title "..." --message "..."` share a MongoDB delivery record. Use the same message in both paths. Changing the wording creates a new announcement. Changing the title, formatting, button or order of the same points does not. Each inbox is reserved before sending. If the provider times out, check the provider log before any manual recovery. A missing acknowledgement does not prove that delivery failed.

Run `npm run test:mail` against local MongoDB to check duplicate submissions and template links using a fake provider. The website URL is independent of the verified sender address.

## Production Deployment (Render)

1. **Cloudinary Setup (Optional):** Create a Cloudinary account and copy the **Cloud name**, **API Key**, and **API Secret**.
2. **urBackend Setup (Optional):** Create a project on [urBackend](https://urbackend.bitbros.in/dashboard) and copy the **Secret Key**.
3. **Environment Variables:** In your **Render Dashboard** under **Environment**, define the following variables:
   - `NODE_ENV=production`
   - `MONGODB_URI` (Your MongoDB Atlas connection string)
   - `SESSION_SECRET` (A strong random string for sessions)
   - `CLOUDINARY_CLOUD_NAME` (Optional, for PDF uploads)
   - `CLOUDINARY_KEY` (Optional, for PDF uploads)
   - `CLOUDINARY_SECRET` (Optional, for PDF uploads)
   - `URBACKEND_API_KEY` (Optional, to enable Welcome emails on signup)
4. **Deploy:** Deploy the application. Render will automatically build the dependencies and start the app with `npm start`. Sessions are persisted to a `sessions` collection in MongoDB Atlas so users remain signed in across redeploys.

## Contributing

Contributors from any college or background are welcome.

1. **Fork the Repository:** Create a personal fork of this repository on GitHub.
2. **Clone your Fork:** Clone the repository to your local machine.
3. **Create a Branch:** Create a branch for your feature or bug fix:
   ```bash
   git checkout -b feature/your-feature-name
   ```
4. **Make Changes & Test:** Write clean code, adhere to the project structure, and verify changes locally.
5. **Commit & Push:** Commit your changes with a clear message and push them to your fork:
   ```bash
   git commit -m "Add feature details"
   git push origin feature/your-feature-name
   ```
6. **Open a Pull Request:** Go to the original repository on GitHub and open a Pull Request (PR) from your branch. Please describe your changes clearly in the PR description.
