SCHOOL ADMIT CARD MAKER
=======================

HOW TO RUN
  1. Unzip the folder.
  2. Double-click index.html (use Google Chrome or Microsoft Edge).
  No internet, server, or installation is needed. All data is saved in your browser (LocalStorage).

FIRST-TIME SETUP
  1. School Profile   -> enter school name, address, DISE code, phone, email, upload logo.
  2. Settings         -> upload principal signature, set default session and instructions.
  3. Students         -> add students, or use Bulk Student Import (Excel/CSV).
  4. Exam Management  -> create an exam, then open Timetable Builder and add subjects + dates.
  5. Card Designer    -> (optional) change layout, fonts, sizes and colours with live preview.
  6. Admit Card Maker -> choose exam, select students, Generate Preview, then Print.

CARD DESIGNER (new)
  - School name always stays on ONE line (font shrinks automatically if the name is long).
  - Address is limited to a maximum of TWO lines (font shrinks automatically if needed).
  - Layouts: Portrait A4 with 4 cards (2x2), Landscape A4 with 4 cards, Portrait with 2 big cards,
    Portrait with 6 cards. The printer page orientation is set automatically.
  - Change font style, text sizes, colours, border, logo/photo size, timetable row height, etc.
  - Quick colour themes: Classic Black, Royal Blue, Forest Green, Maroon.
  - "Auto-fill empty space" makes timetable rows taller so the card looks full.
  - Everything is saved automatically and included in Backup & Restore.

STUDENT PHOTO FROM A LINK
  - Add/Edit Student: paste a direct image link (e.g. https://i.postimg.cc/xxxx/photo.jpg) in "Photo link",
    or upload a photo from the computer.
  - Bulk Import: add a column named "Photo URL" (download the sample template to see it).
  - Link photos need internet while previewing/printing (the app waits for them to load before printing).
    Use a DIRECT image link ending in .jpg/.png. Links to web pages or Google Drive "view" pages will not work.

SIGNATURE LINES
  Card Designer -> Instructions & signatures: switch the line above "Student/Parent Signature" and
  above "Principal" on or off, independently.

PRINTING (important for exactly 4 cards per A4 page)
  In the Chrome print window set:
    Destination : your printer, or "Save as PDF"
    Paper size  : A4  (orientation follows the layout you chose)
    Margins     : None
    Scale       : 100% / Default
    Options     : tick "Background graphics"
  Default layout: each page holds 4 cards (2 x 2). 40 students = 10 pages. 10 students = 3 pages (4 + 4 + 2).
  Tip: Settings -> "Print Test Page" prints 4 sample cards so you can check your printer first.

EXCEL (.xlsx / .xls) SUPPORT
  CSV import/export works fully offline with no extra files.
  For Excel files offline, download SheetJS once (xlsx.full.min.js, from https://cdn.sheetjs.com or
  cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js) and save it as:
      lib/xlsx.full.min.js
  If the file is missing, the app tries to load it from the internet automatically when online.
  Without it (and offline), save your Excel sheet as CSV and import that instead.

BACKUP
  Browser data can be lost if you clear browsing data. Use "Backup & Restore" regularly to download a
  JSON backup, and keep it somewhere safe.

FILES
  index.html   - page structure
  style.css    - styling and A4 print layout
  script.js    - all application logic
  lib/         - optional folder for xlsx.full.min.js
