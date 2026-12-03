# Corner Table - restaurant ordering app

React + Express + MongoDB.

- Customers register with a phone number, order food from their table, watch the order
  move through 4 steps (with moving animations), cancel it (early), and rate it after it is served.
  A customer who forgets the password can reset it with the phone number.
- Staff see the orders and move them forward (no phone numbers, no prices, no cancel).
- The super admin sees everything: orders, analytics, menu, customers and staff.
  Admin can cancel an order until it is served.

## Folder structure

    restaurant-full-v2/
    |-- backend/                      Express + MongoDB
    |   |-- .env                      <-- paste your Atlas link here
    |   |-- server.js                 all API routes
    |   |-- models.js                 User, Menu, Order schemas
    |   |-- db.js                     connects + adds starting menu and admin
    |   `-- middleware.js             login guards (customer / staff / admin)
    `-- frontend/src/                 React
        |-- App.jsx                   all pages (routes)
        |-- api.js                    every call to the backend
        |-- auth.js                   saved logins (customer, staff, admin are separate)
        |-- pages/
        |   |-- Login.jsx             one login page used for customer, staff and admin
        |   |-- Register.jsx          customer sign up
        |   |-- ResetPassword.jsx     forgot password
        |   |-- Menu.jsx              customer menu + cart
        |   |-- MyOrders.jsx          customer order progress, cancel, rating
        |   |-- Staff.jsx             staff dashboard
        |   `-- Admin.jsx             admin dashboard (Orders / Analytics / Menu / Staff)
        `-- components/
            |-- Header.jsx            customer header
            |-- AuthLayout.jsx        login page layout
            |-- OrderTracker.jsx      the 4-step progress bar
            |-- OrdersBoard.jsx       order list used by admin and staff
            |-- RateOrder.jsx         star rating + feedback form
            |-- Stars.jsx             shows stars like ★★★★☆
            |-- AdminAnalytics.jsx    sales numbers and charts
            |-- AdminMenu.jsx         add / edit / remove dishes, image link, availability
            |-- AdminCustomers.jsx    customer list, totals, order history
            |-- FoodPhoto.jsx         dish photo (falls back to an emoji if the link is broken)
            |-- StatusBanner.jsx      animated message on each customer order
            `-- AdminStaff.jsx        add / edit / remove staff

## Run it

1. Open backend/.env and paste your MongoDB Atlas link in MONGO_URI (see "Atlas setup" below).
2. Terminal 1:
       cd backend
       npm install
       npm start
   You should see: MongoDB connected ... Backend running on https://smart-dine-resturent.onrender.com/
3. Terminal 2:
       cd frontend
       npm install
       npm run dev
4. Open http://localhost:5173

.env starts with a dot, so Finder hides it. Press Cmd+Shift+. to show it,
or run:  open -e backend/.env

If you update from an older version, stop the old backend first (Ctrl + C in its
Terminal window), otherwise you get "address already in use :::5000".

## Pages

| Address          | Who      | What                                                |
|------------------|----------|-----------------------------------------------------|
| /login           | customer | log in with phone + password                        |
| /register        | customer | create an account                                   |
| /reset-password  | customer | forgot password                                     |
| /                | customer | menu, cart, place order                             |
| /orders          | customer | my orders, live progress, cancel, rate              |
| /staff/login     | staff    | staff login                                         |
| /staff           | staff    | orders only                                         |
| /admin/login     | admin    | admin login                                         |
| /admin           | admin    | Orders, Analytics, Menu, Customers and Staff tabs   |

## Roles

| Can do                                      | Customer | Staff | Admin |
|---------------------------------------------|:--------:|:-----:|:-----:|
| Order food and see own order progress       |    yes   |   -   |   -   |
| Cancel own order (only while "placed")      |    yes   |   -   |   -   |
| Rate own order (after it is served)         |    yes   |   -   |   -   |
| See table number, customer name, items      |     -    |  yes  |  yes  |
| Move an order to the next step              |     -    |  yes  |  yes  |
| See customer phone, prices, totals, ratings |     -    |   no  |  yes  |
| Cancel an order (until it is served)        |     -    |   no  |  yes  |
| See analytics                               |     -    |   no  |  yes  |
| Add / edit / remove menu items              |     -    |   no  |  yes  |
| Change dish availability                    |     -    |   no  |  yes  |
| See the customer list and order history     |     -    |   no  |  yes  |
| Add / edit / remove staff                   |     -    |   no  |  yes  |

Staff never receive phone numbers, prices, totals or ratings from the server.
When the admin removes a staff member, that person is logged out on their next click.

## Order steps

placed -> preparing -> ready -> served      (or "cancelled")

- An order moves ONE step forward at a time. It can't skip a step or go back.
- A cancelled order can't move any more.

## Cancel rules

- Customer: can cancel only while the order is "placed". Once the kitchen starts
  preparing, the Cancel button disappears.
- Admin: can cancel until the order is served. A served order can't be cancelled by anyone.
- Staff: can never cancel.
- Cancelled orders are NOT counted as sales in analytics.

## Rating

After an order is "served", the customer sees a rating box: 1 to 5 stars and an
optional message (up to 500 letters). One rating per order. The admin sees the
rating on the order and in Analytics. Staff do not see ratings.

## Analytics (admin)

Total sales, today's sales, this month's sales, average order, cancelled orders,
number of customers, average rating, last 7 days chart, last 6 months chart,
most selling items, busiest tables, orders by step, rating breakdown and the
latest customer feedback.

"Today" and "this month" use the time of the computer that runs the backend.
Cancelled orders are not included in sales.

## Forgot password (customers)

On the login page click "Forgot password?", enter the registered phone number and a new
password. If the number belongs to a customer account, the password is changed.
Staff and admin can NOT use this (the admin changes a staff password in the Staff tab).

Important: there is no SMS code, so anyone who knows a customer's phone number can reset
that customer's password. This is fine for learning and small tests. For a real restaurant,
add an SMS code (OTP) check before going live.

## Dish photos

In Admin -> Menu, each dish has an "Image link (URL)". Upload the photo anywhere you like
(for example an image hosting site), copy the direct link (starts with https://) and paste it.
A small preview appears while you type. If a link is empty or broken, the old emoji is shown.

## Customers (admin)

Admin -> Customers shows every customer: name, phone, join date, number of orders,
total spent (cancelled orders are not counted), last order time, and the full order
history (click "History"). You can search by name or phone number.

## Animations

Menu cards slide in, buttons react when pressed, the cart numbers bounce, and after
ordering a check mark is drawn. Each order step has its own moving message
(waiting dots, cooking steam, ringing bell) and the progress bar fills and pulses.
Animations are turned off for people who set "reduce motion" on their device.

## Dish availability

- Available: normal.
- Late: the card shows "Running late", customers can still order it.
- Not available: the card is greyed out and the server rejects orders that include it.

## Admin login (default)

Phone: 01700000000     Password: admin123

Change both in backend/.env BEFORE the first start.
The admin is created only once. To change it later, delete that user in Atlas
(collection "users") and restart the backend.

## Adding staff

1. Log in at /admin/login.
2. Open the Staff tab, fill in name, phone and password, click "Add staff".
3. Give the staff member the phone number and password. They log in at /staff/login.

## Logins are separate

The customer, staff and admin logins are saved separately in the browser, so
logging out of one never logs out the others.

## MongoDB Atlas setup (free)

1. Sign up at mongodb.com/atlas (no credit card needed).
2. Create a free cluster (M0). Pick a region near you.
3. Database Access: create a database user. Use a password with letters and numbers only.
4. Network Access: Add IP Address -> Allow access from anywhere (fine for learning).
5. Open your cluster: Connect -> Drivers -> Node.js, and copy the connection string.
6. Replace <db_password> with your real password (no < > brackets) and add the database
   name "restaurant" right after .net/ so it looks like this:

       mongodb+srv://myuser:mypass123@cluster0.abcde.mongodb.net/restaurant?retryWrites=true&w=majority

7. Paste it into backend/.env on one line, with no quotes:

       MONGO_URI=mongodb+srv://myuser:mypass123@cluster0.abcde.mongodb.net/restaurant?retryWrites=true&w=majority

## Problems

- "bad auth / Authentication failed": the username or password in MONGO_URI is wrong.
  Reset the database user's password in Atlas (Database Access) and use letters and numbers only.
- "Server selection timed out": Atlas Network Access does not allow your IP.
- "EADDRINUSE :::5000": the old backend is still running. Press Ctrl + C in its Terminal
  window, or run:  kill -9 $(lsof -ti :5000)
- The page says it cannot reach the server: the backend is not running (Terminal 1).
- Never share or upload backend/.env. It contains your database password.

## API (backend)

    POST /api/register                          customer sign up
    POST /api/login                             login (customer, staff, admin)
    POST /api/reset-password                    forgot password, customers only
    GET  /api/menu                              menu (everyone)

    POST /api/orders                            place an order (customer)
    GET  /api/orders/mine                       my orders (customer)
    PUT  /api/orders/:id/cancel                 cancel my order, only while "placed" (customer)
    PUT  /api/orders/:id/rating                 rate my served order (customer)

    GET  /api/manage/orders                     all orders (staff, admin)
    PUT  /api/manage/orders/:id/status          move one step forward (staff, admin)

    PUT  /api/admin/orders/:id/cancel           cancel an order until it is served (admin)
    GET  /api/admin/customers                   customer list with totals (admin)
    GET  /api/admin/customers/:id/orders        one customer's order history (admin)
    GET  /api/admin/analytics                   sales numbers (admin)
    POST/PUT/DELETE /api/admin/menu[/:id]       manage dishes (admin)
    GET/POST/PUT/DELETE /api/admin/staff[/:id]  manage staff (admin)
# Smart-Dine---Resturent
