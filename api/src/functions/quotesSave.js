const { app } = require('@azure/functions');
const sql = require('mssql');

app.http('quotesSave', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'quotes',
  handler: async (request, context) => {
    try {
      const q = await request.json();
      if (!q._id || !q._submittedBy || !q._status) {
        return { status: 400, jsonBody: { error: '_id, _submittedBy, _status required' } };
      }
      await sql.connect(process.env.SQL_CONNECTION_STRING);
      const r = new sql.Request();
      r.input('id', sql.NVarChar(50), q._id);
      r.input('submittedBy', sql.NVarChar(100), q._submittedBy);
      r.input('submitterName', sql.NVarChar(200), q._submitterName || null);
      r.input('agency', sql.NVarChar(200), q._agency || null);
      r.input('clientFirst', sql.NVarChar(100), q.clientFirstName || null);
      r.input('clientLast', sql.NVarChar(100), q.clientLastName || null);
      r.input('status', sql.NVarChar(30), q._status);
      r.input('payload', sql.NVarChar(sql.MAX), JSON.stringify(q));
      r.input('boNote', sql.NVarChar(sql.MAX), q._boNote || null);
      r.input('reviewedBy', sql.NVarChar(200), q._reviewedBy || null);
      r.input('reviewedAt', sql.DateTime2, q._reviewedAt ? new Date(q._reviewedAt) : null);

      await r.query(`
        MERGE Quotes AS target
        USING (SELECT @id AS Id) AS src ON target.Id = src.Id
        WHEN MATCHED THEN UPDATE SET
          Status = @status, PayloadJson = @payload, BoNote = @boNote,
          ReviewedBy = @reviewedBy, ReviewedAt = @reviewedAt,
          ClientFirstName = @clientFirst, ClientLastName = @clientLast
        WHEN NOT MATCHED THEN INSERT
          (Id, SubmittedBy, SubmitterName, Agency, ClientFirstName, ClientLastName,
           Status, PayloadJson, BoNote, ReviewedBy, ReviewedAt)
          VALUES (@id, @submittedBy, @submitterName, @agency, @clientFirst, @clientLast,
                  @status, @payload, @boNote, @reviewedBy, @reviewedAt);
      `);
      return { jsonBody: { ok: true, id: q._id } };
    } catch (e) {
      context.error(e);
      return { status: 500, jsonBody: { error: e.message } };
    }
  }
});
