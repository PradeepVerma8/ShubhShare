# One-Time QR

Chrome reproduced the old limited-use summary after clearing the PIN and reducing five reveals to one. The same interaction cleared the summary after the edit. The first extended run exposed an empty-message validation gap, subsequently patched.

In the local database fixture test_deep_private_limits checked a 900-second record, five successful reveals and rejection of a sixth. The suite also covers a concurrent single reveal, file and PIN handling, zero and over-limit reveal and expiry values. The preview handler renders synchronously without a database call. Native password-manager autofill across browsers remains unverified.
