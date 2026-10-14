use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::io::Read;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};
use uuid::Uuid;

pub const MAX_ATTACHMENT_SIZE: usize = 20 * 1024 * 1024;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Note {
    pub id: String,
    pub title: String,
    pub text: String,
    pub content: Value,
    pub created_at: i64,
    pub updated_at: i64,
    pub deleted_at: Option<i64>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Attachment {
    pub id: String,
    pub note_id: String,
    pub name: String,
    pub mime: String,
    pub size: usize,
}

pub struct Store {
    pub connection: Connection,
}

fn now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}

// Section creation fixes the original completion date, independently of later note edits.
fn protect_revision_dates(previous: &Value, next: &mut Value) -> Result<(), String> {
    let Some(sections) = next.pointer_mut("/attrs/revisionSections") else {
        return Ok(());
    };
    let sections = sections.as_array_mut().ok_or("Invalid revision sections")?;
    let mut old = std::collections::HashMap::new();
    if let Some(items) = previous
        .pointer("/attrs/revisionSections")
        .and_then(Value::as_array)
    {
        for item in items {
            if let Some(id) = item["id"].as_str() {
                old.entry(id).or_insert(item);
            }
        }
    }
    let mut ids = std::collections::HashSet::new();
    for section in sections {
        let id = section
            .get("id")
            .and_then(Value::as_str)
            .ok_or("Invalid revision section ID")?
            .to_owned();
        if !ids.insert(id.clone()) {
            return Err("Duplicate revision section ID".into());
        }
        if let Some(saved) = old.get(id.as_str()) {
            section["finishedAt"] = saved["finishedAt"].clone();
            section["createdAt"] = saved["createdAt"].clone();
        }
        let name = section["name"]
            .as_str()
            .ok_or("Invalid revision section name")?;
        if name.trim().is_empty() || name.chars().count() > 160 {
            return Err("Invalid revision section name".into());
        }
        let finished = section["finishedAt"]
            .as_i64()
            .ok_or("Invalid first completion date")?;
        if finished < 0 || finished > now() {
            return Err("First completion date must be at or before now".into());
        }
        if section["createdAt"].as_i64().is_none() {
            return Err("Invalid section creation date".into());
        }
        let intervals = section["intervals"]
            .as_array()
            .ok_or("Invalid reminder intervals")?;
        let mut days = std::collections::HashSet::new();
        if intervals.is_empty()
            || intervals.iter().any(|value| match value.as_i64() {
                Some(day) => !(1..=3650).contains(&day) || !days.insert(day),
                None => true,
            })
        {
            return Err("Reminder intervals must be unique whole days from 1 to 3650".into());
        }
        if !section["reviewed"].is_object() {
            return Err("Invalid revision review history".into());
        }
    }
    Ok(())
}

impl Store {
    pub fn open(path: &Path) -> Result<Self, String> {
        let connection = Connection::open(path).map_err(|e| e.to_string())?;
        connection
            .busy_timeout(std::time::Duration::from_secs(5))
            .map_err(|e| e.to_string())?;
        connection
            .execute_batch(
                "PRAGMA journal_mode=WAL;
             PRAGMA foreign_keys=ON;
             CREATE TABLE IF NOT EXISTS notes (
               id TEXT PRIMARY KEY, title TEXT NOT NULL, text TEXT NOT NULL,
               content TEXT NOT NULL, created_at INTEGER NOT NULL,
               updated_at INTEGER NOT NULL, deleted_at INTEGER
             );
             CREATE TABLE IF NOT EXISTS attachments (
               id TEXT PRIMARY KEY, note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
               name TEXT NOT NULL, mime TEXT NOT NULL, data BLOB NOT NULL
             );
             CREATE INDEX IF NOT EXISTS notes_updated ON notes(updated_at DESC);
             PRAGMA user_version=1;",
            )
            .map_err(|e| e.to_string())?;
        Ok(Self { connection })
    }

    pub fn list(&self) -> Result<Vec<Note>, String> {
        let mut statement = self.connection.prepare(
            "SELECT id,title,text,content,created_at,updated_at,deleted_at FROM notes ORDER BY updated_at DESC"
        ).map_err(|e| e.to_string())?;
        let rows = statement
            .query_map([], |row| {
                let raw: String = row.get(3)?;
                let content = serde_json::from_str(&raw).map_err(|e| {
                    rusqlite::Error::FromSqlConversionFailure(
                        3,
                        rusqlite::types::Type::Text,
                        Box::new(e),
                    )
                })?;
                Ok(Note {
                    id: row.get(0)?,
                    title: row.get(1)?,
                    text: row.get(2)?,
                    content,
                    created_at: row.get(4)?,
                    updated_at: row.get(5)?,
                    deleted_at: row.get(6)?,
                })
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }

    pub fn create(&self) -> Result<Note, String> {
        let timestamp = now();
        let note = Note {
            id: Uuid::new_v4().to_string(),
            title: "New Note".into(),
            text: String::new(),
            content: json!({"type":"doc","content":[{"type":"paragraph"}]}),
            created_at: timestamp,
            updated_at: timestamp,
            deleted_at: None,
        };
        self.connection.execute(
            "INSERT INTO notes (id,title,text,content,created_at,updated_at) VALUES (?1,?2,?3,?4,?5,?6)",
            params![note.id, note.title, note.text, note.content.to_string(), timestamp, timestamp]
        ).map_err(|e| e.to_string())?;
        Ok(note)
    }

    #[cfg(test)]
    pub fn update(&self, note: &Note) -> Result<(), String> {
        self.update_owned(note.clone())
    }

    pub fn update_owned(&self, mut note: Note) -> Result<(), String> {
        #[cfg(feature = "native-benchmark")]
        let timing = std::time::Instant::now();
        if note.content.get("type").and_then(Value::as_str) != Some("doc") {
            return Err("Invalid note document".into());
        }
        let previous: Option<Option<String>> = self
            .connection
            .query_row(
                "SELECT json_extract(content, '$.attrs.revisionSections') FROM notes WHERE id=?1 AND deleted_at IS NULL",
                [&note.id],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;
        let previous = previous.ok_or("This note no longer exists or is in Recently Deleted")?;
        let sections: Value = previous
            .as_deref()
            .map(serde_json::from_str)
            .transpose()
            .map_err(|e| e.to_string())?
            .unwrap_or(Value::Null);
        let previous = json!({"attrs":{"revisionSections":sections}});
        #[cfg(feature = "native-benchmark")]
        let read_parse_ms = timing.elapsed().as_secs_f64() * 1000.0;
        protect_revision_dates(&previous, &mut note.content)?;
        #[cfg(feature = "native-benchmark")]
        let clone_validate_ms = timing.elapsed().as_secs_f64() * 1000.0 - read_parse_ms;
        let serialized = note.content.to_string();
        #[cfg(feature = "native-benchmark")]
        let serialize_ms =
            timing.elapsed().as_secs_f64() * 1000.0 - read_parse_ms - clone_validate_ms;
        let changed = self.connection.execute(
            "UPDATE notes SET title=?2,text=?3,content=?4,updated_at=?5 WHERE id=?1 AND deleted_at IS NULL",
            params![note.id, note.title, note.text, serialized, note.updated_at]
        ).map_err(|e| e.to_string())?;
        if changed != 1 {
            return Err("This note no longer exists or is in Recently Deleted".into());
        }
        #[cfg(feature = "native-benchmark")]
        crate::benchmark::record(
            "store_save",
            json!({"readParseMs":read_parse_ms,"cloneValidateMs":clone_validate_ms,"serializeMs":serialize_ms,"totalMs":timing.elapsed().as_secs_f64()*1000.0,"contentBytes":serialized.len()}),
        );
        Ok(())
    }

    pub fn set_deleted(&self, id: &str, deleted: bool) -> Result<(), String> {
        let deleted_at = if deleted { Some(now()) } else { None };
        let changed = self
            .connection
            .execute(
                "UPDATE notes SET deleted_at=?2 WHERE id=?1",
                params![id, deleted_at],
            )
            .map_err(|e| e.to_string())?;
        if changed != 1 {
            return Err("Note not found".into());
        }
        Ok(())
    }

    pub fn add_attachment(
        &self,
        note_id: &str,
        name: &str,
        mime: &str,
        data: &[u8],
    ) -> Result<Attachment, String> {
        if data.len() > MAX_ATTACHMENT_SIZE {
            return Err("Attachments must be 20 MB or smaller".into());
        }
        let active: bool = self
            .connection
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM notes WHERE id=?1 AND deleted_at IS NULL)",
                [note_id],
                |row| row.get(0),
            )
            .map_err(|e| e.to_string())?;
        if !active {
            return Err("Note not found or in Recently Deleted".into());
        }
        let name = name
            .rsplit(['/', '\\'])
            .next()
            .unwrap_or("attachment")
            .trim();
        if name.is_empty() || name == "." || name == ".." || name.contains('\0') || name.len() > 255
        {
            return Err("Invalid attachment filename".into());
        }
        let attachment = Attachment {
            id: Uuid::new_v4().to_string(),
            note_id: note_id.into(),
            name: name.into(),
            mime: mime.into(),
            size: data.len(),
        };
        self.connection
            .execute(
                "INSERT INTO attachments (id,note_id,name,mime,data) VALUES (?1,?2,?3,?4,?5)",
                params![
                    attachment.id,
                    attachment.note_id,
                    attachment.name,
                    attachment.mime,
                    data
                ],
            )
            .map_err(|e| e.to_string())?;
        Ok(attachment)
    }

    pub fn attachment(&self, id: &str) -> Result<(String, Vec<u8>), String> {
        self.connection
            .query_row(
                "SELECT name,data FROM attachments WHERE id=?1",
                [id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .map_err(|e| e.to_string())
    }

    pub fn import_file(&self, note_id: &str, path: &Path) -> Result<Attachment, String> {
        let file = std::fs::File::open(path).map_err(|e| e.to_string())?;
        let metadata = file.metadata().map_err(|e| e.to_string())?;
        if !metadata.is_file() {
            return Err("Choose a file, rather than a folder".into());
        }
        if metadata.len() > MAX_ATTACHMENT_SIZE as u64 {
            return Err("Attachments must be 20 MB or smaller".into());
        }
        let name = path
            .file_name()
            .ok_or("Invalid filename")?
            .to_string_lossy();
        let mime = mime_guess::from_path(path)
            .first_or_octet_stream()
            .to_string();
        let mut data = Vec::new();
        file.take((MAX_ATTACHMENT_SIZE + 1) as u64)
            .read_to_end(&mut data)
            .map_err(|e| e.to_string())?;
        self.add_attachment(note_id, &name, &mime, &data)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn revision_sections_keep_completion_dates_and_removed_content_after_reopen() {
        let path =
            std::env::temp_dir().join(format!("revision-sections-{}.sqlite", Uuid::new_v4()));
        let store = Store::open(&path).unwrap();
        let mut note = store.create().unwrap();
        note.content = json!({"type":"doc", "attrs":{"revisionSections":[{
            "id":"section-1", "name":"Memory", "description":"", "finishedAt":1000,
            "createdAt":2000, "intervals":[3,7], "reviewed":{}
        }]}, "content":[{"type":"paragraph","attrs":{"revisionIds":["section-1"]},"content":[{"type":"text","text":"First version"}]}]});
        store.update(&note).unwrap();
        note.content["attrs"]["revisionSections"][0]["finishedAt"] = json!(9999);
        note.content["attrs"]["revisionSections"][0]["createdAt"] = json!(9999);
        note.content["attrs"]["revisionSections"][0]["reviewed"] = json!({"3":3000});
        note.content["content"] = json!([{"type":"paragraph"}]);
        store.update(&note).unwrap();
        drop(store);
        let reopened = Store::open(&path).unwrap();
        let saved = reopened.list().unwrap().remove(0);
        let section = &saved.content["attrs"]["revisionSections"][0];
        assert_eq!(section["finishedAt"], 1000);
        assert_eq!(section["createdAt"], 2000);
        assert_eq!(section["reviewed"]["3"], 3000);
        assert_eq!(saved.content["content"], json!([{"type":"paragraph"}]));
        note.content["attrs"]["revisionSections"][0]["intervals"] = json!([0]);
        assert!(reopened.update(&note).is_err());
        drop(reopened);
        std::fs::remove_file(path).unwrap();
    }

    #[test]
    fn many_reordered_sections_keep_original_dates_and_reject_duplicates_atomically() {
        let store = Store::open(Path::new(":memory:")).unwrap();
        let mut note = store.create().unwrap();
        let sections: Vec<Value> = (0..500).map(|i| json!({
            "id":format!("section-{i}"), "name":format!("第 {i} 节"), "description":"",
            "finishedAt":1000+i, "createdAt":2000+i, "intervals":[1,3,7,15,30], "reviewed":{}
        })).collect();
        note.content = json!({"type":"doc", "attrs":{"revisionSections":sections}, "content":[{"type":"paragraph"}]});
        store.update(&note).unwrap();
        let reordered = note.content["attrs"]["revisionSections"]
            .as_array_mut()
            .unwrap();
        reordered.reverse();
        for section in reordered.iter_mut() {
            section["finishedAt"] = json!(9999);
            section["createdAt"] = json!(9999);
        }
        store.update(&note).unwrap();
        let saved = store.list().unwrap().remove(0);
        for (index, section) in saved.content["attrs"]["revisionSections"]
            .as_array()
            .unwrap()
            .iter()
            .enumerate()
        {
            assert_eq!(section["finishedAt"], 1499 - index);
            assert_eq!(section["createdAt"], 2499 - index);
        }
        let sections = note.content["attrs"]["revisionSections"]
            .as_array_mut()
            .unwrap();
        sections.push(sections[0].clone());
        assert_eq!(
            store.update(&note).unwrap_err(),
            "Duplicate revision section ID"
        );
        assert_eq!(store.list().unwrap()[0].content, saved.content);
    }

    #[test]
    fn native_file_import_preserves_bytes_and_detects_image_type() {
        let path = std::env::temp_dir().join(format!("revision-import-{}.png", Uuid::new_v4()));
        std::fs::write(&path, b"original file bytes").unwrap();
        let store = Store::open(Path::new(":memory:")).unwrap();
        let note = store.create().unwrap();
        let attachment = store.import_file(&note.id, &path).unwrap();
        assert_eq!(attachment.mime, "image/png");
        assert_eq!(
            store.attachment(&attachment.id).unwrap().1,
            b"original file bytes"
        );
        std::fs::remove_file(&path).unwrap();
        assert_eq!(
            store.attachment(&attachment.id).unwrap().1,
            b"original file bytes"
        );
        assert!(store.import_file(&note.id, &path).is_err());
    }

    #[test]
    fn notes_and_attachment_bytes_survive_reopen() {
        let path = std::env::temp_dir().join(format!("revision-test-{}.sqlite", Uuid::new_v4()));
        let note_id;
        let attachment_id;
        {
            let store = Store::open(&path).unwrap();
            let mut note = store.create().unwrap();
            note.title = "Persistent thought".into();
            note.text = "Checklist and table".into();
            note.content = json!({"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Hello"}]}]});
            store.update(&note).unwrap();
            let attachment = store
                .add_attachment(&note.id, "../example.txt", "text/plain", b"stored bytes")
                .unwrap();
            assert_eq!(attachment.name, "example.txt");
            note_id = note.id;
            attachment_id = attachment.id;
        }
        {
            let store = Store::open(&path).unwrap();
            let notes = store.list().unwrap();
            assert_eq!(notes[0].id, note_id);
            assert_eq!(notes[0].title, "Persistent thought");
            assert_eq!(
                notes[0].content["content"][0]["content"][0]["text"],
                "Hello"
            );
            assert_eq!(store.attachment(&attachment_id).unwrap().1, b"stored bytes");
        }
        std::fs::remove_file(path).unwrap();
    }

    #[test]
    fn trash_preserves_content_and_blocks_stale_saves() {
        let store = Store::open(Path::new(":memory:")).unwrap();
        let note = store.create().unwrap();
        store.set_deleted(&note.id, true).unwrap();
        assert!(store.list().unwrap()[0].deleted_at.is_some());
        assert!(store.update(&note).is_err());
        assert!(store
            .add_attachment(&note.id, "file.txt", "text/plain", b"test")
            .is_err());
        store.set_deleted(&note.id, false).unwrap();
        assert!(store.list().unwrap()[0].deleted_at.is_none());
        store.update(&note).unwrap();
    }

    #[test]
    fn invalid_documents_and_oversized_attachments_are_rejected() {
        let store = Store::open(Path::new(":memory:")).unwrap();
        let mut note = store.create().unwrap();
        note.content = json!({"type":"not-a-document"});
        assert!(store.update(&note).is_err());
        assert!(store
            .add_attachment(
                &note.id,
                "large.bin",
                "application/octet-stream",
                &vec![0; MAX_ATTACHMENT_SIZE + 1]
            )
            .is_err());
        assert!(store
            .add_attachment("missing", "file.txt", "text/plain", b"test")
            .is_err());
    }
}
