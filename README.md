# Hub Agents roster browser evidence

Tracker item ws1a76r2ew ran on dcnuc3. The build started from source commit 46d03eae8d07987ce705dafa89a8e92eee6b1276. The two scaffolds were registered at b46bc959482f180b062f5002c524c519091be10c. Harness fixed the worker inputs at cea7b7f63de53befbf6c058a686dbb61beb543d5.

Runs used Bun 1.3.14 and Chromium with task-local shared libraries and Inter. The pinned desktop artboard is blob ad8407d5d12c7099b08e23307ca2c4eab1124e13 at 1440 × 960. The footnote is omitted on the approved phone artboard at 390 × 844.

The `approved-plan` files are the saved macOS plan crops. The `design` files are Linux captures of the same saved artboard region. The `built` files are the first worker captures. The strict tester rejected the platform differences before its candidate picture comparison. These captures record a failed check. They do not attest to the final worker revision or a passing release.

The macOS avatar report in commit 8cc9c6b0dd43b16744193e31aa336f083b6201b2 records equal background pixels in the older candidate and its design crop. The two failures require the neutral selected color even though the board uses the success fill. The macOS footnote report in commit ea47ea12ac02728aec15d53200a4246828cfdf1b records a foreground palette mismatch and passing desktop geometry and phone omission.
