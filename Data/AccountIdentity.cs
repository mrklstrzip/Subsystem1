using MongoDB.Bson;

namespace Subsystem1.Data
{
    /// <summary>Reads legacy user ID aliases while keeping studentId as the canonical PM ID.</summary>
    public static class AccountIdentity
    {
        public static string StudentNumberOf(BsonDocument account)
        {
            var value = FirstNonEmpty(account, "studentId", "student_id", "idNumber", "studentID");
            if (value != "") return value;

            BsonValue nested;
            if (account != null && account.TryGetValue("subsystem3", out nested) && nested.IsBsonDocument)
                return FirstNonEmpty(nested.AsBsonDocument, "StudentNumber");

            return "";
        }

        public static string UserIdentifierOf(BsonDocument account)
        {
            var studentNumber = StudentNumberOf(account);
            return studentNumber != "" ? studentNumber : FirstNonEmpty(account, "adminId", "employeeId");
        }

        public static string LoginIdentifierOf(BsonDocument account)
        {
            var studentId = FirstNonEmpty(account, "studentId", "student_id", "adminId");
            if (studentId != "") return studentId;
            return FirstNonEmpty(account, "idNumber", "studentID", "employeeId");
        }

        private static string FirstNonEmpty(BsonDocument document, params string[] fields)
        {
            if (document == null) return "";
            foreach (var field in fields)
            {
                BsonValue value;
                if (!document.TryGetValue(field, out value) || value == null || value.IsBsonNull) continue;
                var text = value.IsString ? value.AsString : value.ToString();
                if (!string.IsNullOrWhiteSpace(text)) return text.Trim();
            }
            return "";
        }
    }
}
