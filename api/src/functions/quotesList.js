const { app } = require('@azure/functions');
const sql = require('mssql');

app.http('quotesList', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'quotes',
  handler: async (request, context) => {
    try {
      const username = request.query.get('username');
      await sql.connect(process.env.SQL_CONNECTION_STRING);
      const r = new sql.Request();
      let result;
      if (username) {
        r.input('u', sql.NVarChar, username);
        result = await r.query('SELECT * FROM Quotes WHERE SubmittedBy = @u ORDER BY CreatedAt DESC');
      } else {
        result = await r.query('SELECT * FROM Quotes ORDER BY CreatedAt DESC');
      }
      const rows = result.recordset.map(row => ({
        ...JSON.parse(row.PayloadJson),
        _id: row.Id,
        _status: row.Status,
        _boNote: row.BoNote,
        _reviewedBy: row.ReviewedBy,
        _reviewedAt: row.ReviewedAt,
      }));
      return { jsonBody: rows };
    } catch (e) {
      context.error(e);
      return { status: 500, jsonBody: { error: e.message } };
    }
  }
});
