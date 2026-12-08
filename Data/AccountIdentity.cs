using System;
using System.Linq;
using System.Text.RegularExpressions;
using MongoDB.Bson;
using MongoDB.Driver;

namespace Subsystem1.Data
{
    /// <summary>Resolves user references and reads school numbers from both user schemas.</summary>
    public static class AccountIdentity
    {
        public const string StudentNumberIsId = "studentNumberIsId";
        public const string SharedAccountFlag = "subsystem3.UseSharedAccount";

        public static BsonValue StoredId(string id)
        {
            ObjectId objectId;
            return ObjectId.TryParse(id, out objectId) ? (BsonValue)new BsonObjectId(objectId) : new BsonString(id);
        }

        public static BsonDocument FindUser(string id)
        {
            if (string.IsNullOrWhiteSpace(id)) return null;
            return SharedDb.Users().Find(Builders<BsonDocument>.Filter.Eq("_id", StoredId(id.Trim()))).FirstOrDefault();
        }

        public static bool HasStudentNumberId(BsonDocument account)
        {
            return account != null && account.GetValue(StudentNumberIsId, false) == BsonBoolean.True &&
                account.GetValue("_id", BsonNull.Value).IsString;
        }

        public static bool UsesSharedAccount(BsonDocument account)
        {
            var profile = account.GetValue("subsystem3", BsonNull.Value) as BsonDocument;
            return profile != null && profile.GetValue("UseSharedAccount", false) == BsonBoolean.True;
        }

        public static bool UsesRootProfile(BsonDocument account)
        {
            var profile = account.GetValue("subsystem3", BsonNull.Value) as BsonDocument;
            return profile != null && (profile.GetValue("UseRootProfile", false) == BsonBoolean.True ||
                profile.GetValue("UseSharedAccount", false) == BsonBoolean.True);
        }

        public static string NormalizeStudentNumber(string value)
        {
            var number = (value ?? "").Trim();
            return Regex.IsMatch(number, "^[0-9]{6}$") ? number.Insert(2, "-") : number;
        }

        public static bool IsSchoolNumber(string value)
        {
            return Regex.IsMatch(value, "^[0-9]{2}-[0-9]{4}$");
        }

        public static FilterDefinition<BsonDocument> MatchStudentNumber(string number)
        {
            var alternate = IsSchoolNumber(number) ? "|" + Regex.Escape(number.Replace("-", "")) : "";
            var pattern = new BsonRegularExpression("^(?:" + Regex.Escape(number) + alternate + ")$", "i");
            var filters = Builders<BsonDocument>.Filter;
            return filters.Or(new[] { "_id", "studentId", "studentID", "studentNumber", "idNumber", "student_id", "subsystem3.StudentNumber" }
                .Select(field => filters.Regex(field, pattern)));
        }

        public static BsonDocument FindUniqueStudent(string studentNumber)
        {
            if (string.IsNullOrWhiteSpace(studentNumber)) return null;

            var matches = SharedDb.Users()
                .Find(MatchStudentNumber(NormalizeStudentNumber(studentNumber)))
                .Limit(2)
                .ToList();

            return matches.Count == 1 ? matches[0] : null;
        }

        public static string NameExtensionOf(BsonDocument account)
        {
            return account.Contains("nameExtension") ? FirstNonEmpty(account, "nameExtension") : FirstNonEmpty(account, "suffix");
        }

        public static UpdateDefinition<BsonDocument> ReplacePassword(BsonDocument account, string password)
        {
            var update = Builders<BsonDocument>.Update
                .Set("password", BCrypt.Net.BCrypt.HashPassword(password)).Set("updatedAt", DateTime.UtcNow);
            if (UsesSharedAccount(account))
                update = update
                    .Set("mustSetPassword", false)
                    .Unset("subsystem3.PasswordHash").Unset("subsystem3.MustSetPassword")
                    .Set("subsystem2Login.FailedLogins", 0).Set("subsystem2Login.LockedUntil", BsonNull.Value)
                    .Set("subsystem3.FailedLogins", 0).Set("subsystem3.LockedUntil", BsonNull.Value)
                    .Inc("subsystem3.SessionVersion", 1).Inc("subsystem3.AccountVersion", 1);
            return update;
        }

        public static string StudentNumberOf(BsonDocument account)
        {
            if (HasStudentNumberId(account)) return account["_id"].AsString;

            var value = FirstNonEmpty(account, "studentId", "studentID", "studentNumber", "idNumber");
            if (value != "") return value;

            BsonValue nested;
            if (account != null && account.TryGetValue("subsystem3", out nested) && nested.IsBsonDocument)
            {
                value = FirstNonEmpty(nested.AsBsonDocument, "StudentNumber");
                if (value != "") return value;
            }

            value = FirstNonEmpty(account, "student_id");
            return value.StartsWith("STU-", StringComparison.OrdinalIgnoreCase) ? "" : value;
        }

        public static string UserIdentifierOf(BsonDocument account)
        {
            var studentNumber = StudentNumberOf(account);
            return studentNumber != "" ? studentNumber : FirstNonEmpty(account, "adminId", "employeeId");
        }

        public static string LoginIdentifierOf(BsonDocument account)
        {
            if (HasStudentNumberId(account)) return account["_id"].AsString;
            var identifier = FirstNonEmpty(account, "studentId", "adminId");
            return identifier != "" ? identifier : UserIdentifierOf(account);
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
