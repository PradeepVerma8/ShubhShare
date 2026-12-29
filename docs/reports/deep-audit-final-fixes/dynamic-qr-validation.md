# Dynamic destinations

The preview previously echoed invalid text. The new path parses addresses locally and renders text only. Retain the application's public HTTPS hostname and default-port restrictions. No destination needs to be fetched.

The isolated backend matrix rejected plain HTTP, text, credentials, malformed hosts, trailing controls, empty ports and encoded carriage returns in main, fallback, next and scheduled destinations. A path with query and fragment round-tripped. Existing schedule and cap tests also passed.
