require 'xcodeproj'
p = Xcodeproj::Project.new('Proof.xcodeproj')
t = p.new_target(:ui_test_bundle, 'UITests', :ios, '17.0')
t.add_file_references([p.main_group.new_file('Flow.swift')])
t.build_configurations.each do |c|
 c.build_settings.merge!({'PRODUCT_BUNDLE_IDENTIFIER'=>'com.harness.TestProfileUI', 'GENERATE_INFOPLIST_FILE'=>'YES','SWIFT_VERSION'=>'5.0','TARGETED_DEVICE_FAMILY'=>'1','TEST_TARGET_NAME'=>''})
end
p.save
s = Xcodeproj::XCScheme.new
s.add_build_target(t)
s.add_test_target(t)
s.save_as(p.path,'Proof',true)
