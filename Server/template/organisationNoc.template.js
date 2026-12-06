const DEPARTMENT_NAMES = {
  CSE: "Computer Science and Engineering",
  IT: "Information Technology",
  ECE: "Electronics and Communication Engineering",
  EE: "Electrical Engineering",
  ME: "Mechanical Engineering",
  CE: "Civil Engineering",
};

// Prevent HTML injection from database values
const escapeHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const ordinal = (value) => {
  const number = Number(value);

  if (!Number.isInteger(number) || number < 1) {
    return "-";
  }

  if ([11, 12, 13].includes(number % 100)) {
    return `${number}th`;
  }

  const suffix =
    {
      1: "st",
      2: "nd",
      3: "rd",
    }[number % 10] || "th";

  return `${number}${suffix}`;
};

const getDepartmentName = (department) => {
  const value = String(department || "").trim();

  return DEPARTMENT_NAMES[value.toUpperCase()] || value || "Not specified";
};

const formatDate = (value, numeric = false) => {
  if (!value) return "-";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "-";
  }

  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: numeric ? "2-digit" : "long",
    year: "numeric",
  }).format(date);
};

const formatPhone = (phone) => {
  if (!phone) return "-";

  const digits = String(phone).replace(/\D/g, "");

  if (digits.length === 10) {
    return `+91-${digits}`;
  }

  return String(phone);
};

// Calculate academic batch from semester and internship date
const getBatch = (semester, referenceDate) => {
  const sem = Number(semester);

  if (!Number.isInteger(sem) || sem < 1 || sem > 8) {
    return "-";
  }

  const date = new Date(referenceDate);

  if (Number.isNaN(date.getTime())) {
    return "-";
  }

  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "numeric",
  }).formatToParts(date);

  const year = Number(parts.find((part) => part.type === "year")?.value);

  const month = Number(parts.find((part) => part.type === "month")?.value);

  // Academic session starts in July
  const academicStartYear = month >= 7 ? year : year - 1;

  const currentYear = Math.ceil(sem / 2);

  const admissionYear = academicStartYear - (currentYear - 1);

  return `${admissionYear}–${admissionYear + 4}`;
};

// Main organisation email template
export const organisationNocMailTemplate = ({
  organisationName,
  department,
  semester,
  batch,
  startDate,
  endDate,
  referenceNumber,
  generatedAt,
  fileName,
  students = [],
  spocName,
  spocEmail,
  spocMobile,
}) => {
  if (!Array.isArray(students) || !students.length) {
    throw new Error("At least one student is required");
  }

  const departmentName = getDepartmentName(department);
  const semesterNumber = Number(semester);
  const academicYear = ordinal(Math.ceil(semesterNumber / 2));
  const semesterText = ordinal(semesterNumber);
  const batchText = batch || getBatch(semesterNumber, startDate);
  const formattedStartDate = formatDate(startDate);
  const formattedEndDate = formatDate(endDate);
  const nocDate = formatDate(generatedAt, true);
  const phone = formatPhone(spocMobile);
  const isPlural = students.length > 1;
  const subject =
    `Internship NOC – ${organisationName} | ` +
    `JGEC | ${department} | ${referenceNumber}`;

  // Generate student table dynamically
  const studentRows = students
    .map(
      (student, index) => `
        <tr style="background-color:${
          index % 2 === 0 ? "#ffffff" : "#f7f7f7"
        };">
          <td style="border:1px solid #cccccc;
            padding:9px; text-align:center;">
            ${index + 1}
          </td>

          <td style="border:1px solid #cccccc;
            padding:9px;">
            ${escapeHtml(student.fullName || student.name || "-")}
          </td>

          <td style="border:1px solid #cccccc;
            padding:9px;">
            ${escapeHtml(student.rollNumber || "-")}
          </td>

          <td style="border:1px solid #cccccc;
            padding:9px; overflow-wrap:anywhere;">
            ${escapeHtml(student.email || "-")}
          </td>

          <td style="border:1px solid #cccccc;
            padding:9px;">
            ${escapeHtml(
              formatPhone(
                student.mobileNumber ||
                  student.mobile ||
                  student.phone ||
                  student.contactNumber,
              ),
            )}
          </td>
        </tr>
      `,
    )
    .join("");

  const html = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport"
    content="width=device-width, initial-scale=1.0">
  <title>Internship NOC - JGEC</title>
</head>

<body style="
  margin:0;
  padding:20px;
  background-color:#ffffff;
  color:#202124;
  font-family:Arial,Helvetica,sans-serif;
  font-size:14px;
  line-height:1.8;
">

  <div style="max-width:850px; margin:0 auto;">

    <p>Dear Sir/Madam,</p>

    <p>
      Greetings from the Training and Placement Cell,
      Jalpaiguri Government Engineering College (JGEC),
      Government of West Bengal.
    </p>

    <p>
      We are pleased to inform you that the following
      ${isPlural ? "students" : "student"} of the
      <strong>
        Department of ${escapeHtml(departmentName)}
        (${escapeHtml(academicYear)} Year,
        ${escapeHtml(semesterText)} Semester,
        ${escapeHtml(batchText)} Batch)
      </strong>
      ${isPlural ? "have" : "has"} been selected to undertake
      an internship at
      <strong>${escapeHtml(organisationName)}</strong>
      from
      <strong>${escapeHtml(formattedStartDate)}</strong>
      to
      <strong>${escapeHtml(formattedEndDate)}</strong>.
    </p>

    <p style="font-weight:bold; margin-bottom:10px;">
      List of ${isPlural ? "students" : "student"}:
    </p>

    <table cellpadding="0" cellspacing="0"
      width="100%"
      style="
        border-collapse:collapse;
        font-family:Arial,Helvetica,sans-serif;
        font-size:12px;
        margin-bottom:22px;
      ">

      <thead>
        <tr style="
          background-color:#f0f0f0;
          color:#202124;
        ">

          <th style="border:1px solid #cccccc;
            padding:9px; text-align:center;">
            Sl. No.
          </th>

          <th style="border:1px solid #cccccc;
            padding:9px; text-align:left;">
            Name
          </th>

          <th style="border:1px solid #cccccc;
            padding:9px; text-align:left;">
            Roll No.
          </th>

          <th style="border:1px solid #cccccc;
            padding:9px; text-align:left;">
            Email ID
          </th>

          <th style="border:1px solid #cccccc;
            padding:9px; text-align:left;">
            Contact No.
          </th>

        </tr>
      </thead>

      <tbody>
        ${studentRows}
      </tbody>

    </table>

    <p>
      This internship is an integral part of the
      B.Tech curriculum and is intended to give
      students industry-relevant, practical exposure.

      The official
      <strong>No Objection Certificate (NOC)</strong>
      issued by our Training and Placement Cell is
      attached to this email for your reference and records
      (<strong>Ref No:</strong>
      ${escapeHtml(referenceNumber)},
      dated ${escapeHtml(nocDate)}).
    </p>

    <p>We kindly request you to:</p>

    <ol style="padding-left:24px; line-height:1.9;">

      <li>
        Acknowledge receipt of this email and the attached NOC.
      </li>

      <li>
        Confirm the reporting date, time, and location
        (or mode of joining) for the students.
      </li>

      <li>
        Share the name and contact details of the mentor
        or reporting supervisor, if available.
      </li>

      <li>
        Issue an internship completion certificate to
        each student at the end of the programme.
      </li>

    </ol>

    <p>
      Please note that the NOC is an electronically
      generated document and should not be altered.
      For any clarification or verification, you may
      contact me directly using the details below.
    </p>

    <p>
      We sincerely thank you for providing this opportunity
      to our students and look forward to a fruitful
      association with your organisation.
    </p>

    <p style="margin-bottom:12px;">
      With best regards,
    </p>

    <div style="line-height:1.65;">

      <strong style="font-size:15px;">
        ${escapeHtml(spocName)}
      </strong>

      <br>

      Single Point of Contact (SPOC), Internship &amp; Training
      <br>

      Training and Placement Cell
      <br>

      <strong>
        Jalpaiguri Government Engineering College
      </strong>

      <br>

      Jalpaiguri – 735102, West Bengal
      <br>

      <strong>Phone:</strong>
      ${escapeHtml(phone)}

      |

      <strong>Email:</strong>
      ${escapeHtml(spocEmail)}

    </div>

    <p style="
      border-top:1px solid #dddddd;
      padding-top:14px;
      margin-top:25px;
      font-size:13px;
    ">
      <strong>Attachment:</strong>
      ${escapeHtml(fileName)}
    </p>

  </div>

</body>
</html>
  `;

  // Plain-text alternative
  const studentList = students
    .map(
      (student, index) =>
        `${index + 1}. ` +
        `${student.fullName || student.name || "-"} | ` +
        `${student.rollNumber || "-"} | ` +
        `${student.email || "-"} | ` +
        `${formatPhone(
          student.mobileNumber ||
            student.mobile ||
            student.phone ||
            student.contactNumber,
        )}`,
    )
    .join("\n");

  const text = `
Dear Sir/Madam,

Greetings from the Training and Placement Cell, Jalpaiguri Government Engineering College (JGEC), Government of West Bengal.

We are pleased to inform you that the following ${isPlural ? "students" : "student"} of the Department of ${departmentName} (${academicYear} Year, ${semesterText} Semester, ${batchText} Batch) ${isPlural ? "have" : "has"} been selected to undertake an internship at ${organisationName} from ${formattedStartDate} to ${formattedEndDate}.

List of students:

Sl. No. | Name | Roll No. | Email ID | Contact No.

${studentList}

This internship is an integral part of the B.Tech curriculum and is intended to give students industry-relevant, practical exposure. The official No Objection Certificate (NOC) issued by our Training and Placement Cell is attached to this email for your reference and records (Ref No: ${referenceNumber}, dated ${nocDate}).

We kindly request you to:

1. Acknowledge receipt of this email and the attached NOC.
2. Confirm the reporting date, time, and location (or mode of joining) for the students.
3. Share the name and contact details of the mentor or reporting supervisor, if available.
4. Issue an internship completion certificate to each student at the end of the programme.

Please note that the NOC is an electronically generated document and should not be altered. For any clarification or verification, you may contact me directly using the details below.

We sincerely thank you for providing this opportunity to our students and look forward to a fruitful association with your organisation.

With best regards,

${spocName}
Single Point of Contact (SPOC), Internship & Training
Training and Placement Cell
Jalpaiguri Government Engineering College
Jalpaiguri – 735102, West Bengal
Phone: ${phone} | Email: ${spocEmail}

Attachment: ${fileName}
  `.trim();

  return {
    subject,
    html,
    text,
  };
};
