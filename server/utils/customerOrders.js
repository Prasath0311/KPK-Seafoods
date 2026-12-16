const { query } = require("../config/db");

function getPhoneTail(phone) {
  const digits = String(phone || "").replace(/\D+/g, "");
  return digits.length >= 7 ? digits.slice(-10) : "";
}

function doesOrderBelongToCustomer(orderRow, userRow) {
  if (!orderRow || !userRow) return false;
  const userId = Number(userRow.id);
  if (orderRow.user_id !== null && orderRow.user_id !== undefined) {
    return Number(orderRow.user_id) === userId;
  }
  const userEmail = String(userRow.email || "").trim().toLowerCase();
  const orderEmail = String(orderRow.user_email || "").trim().toLowerCase();
  if (userEmail && orderEmail && userEmail === orderEmail) return true;

  const userTail = getPhoneTail(userRow.phone);
  const orderTail = getPhoneTail(orderRow.phone);
  return Boolean(userTail && orderTail && userTail === orderTail);
}

async function getOrdersForCustomerRow(userRow) {
  if (!userRow) return [];
  const userId = Number(userRow.id);
  if (!Number.isFinite(userId)) return [];
  const tail = getPhoneTail(userRow.phone);
  const email = String(userRow.email || "").trim();

  const res = await query(
    `SELECT * FROM orders
     WHERE user_id = $1
        OR (
          user_id IS NULL
          AND (
            ($2 <> '' AND LOWER(user_email) = LOWER($2))
            OR ($3 <> '' AND LENGTH(REGEXP_REPLACE(phone, '[^0-9]', '', 'g')) >= LENGTH($3)
                AND RIGHT(REGEXP_REPLACE(phone, '[^0-9]', '', 'g'), LENGTH($3)) = $3)
          )
        )
     ORDER BY created_at DESC`,
    [userId, email, tail]
  );
  return res.rows;
}

module.exports = {
  getPhoneTail,
  doesOrderBelongToCustomer,
  getOrdersForCustomerRow
};
