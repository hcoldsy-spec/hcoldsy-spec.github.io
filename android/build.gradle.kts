// H MART 안드로이드 앱: https://hcoldsy-spec.github.io/hmart/ 를 전체 화면으로 여는 껍데기(TWA). 화면은 웹에서 고치면 바로 바뀐다.
// 빌드(JDK 17 이상, 안드로이드 SDK 36, Gradle 8.13 이상): HMART_KEYSTORE와 HMART_KEYSTORE_PASSWORD를 정하고 gradle -p android assembleRelease bundleRelease
plugins {
    id("com.android.application") version "8.13.0"
}

android {
    namespace = "io.github.hcoldsy_spec.hmart"
    compileSdk = 36

    defaultConfig {
        applicationId = "io.github.hcoldsy_spec.hmart"
        minSdk = 26
        targetSdk = 36
        versionCode = 2 // 새 파일을 낼 때마다 1씩 올린다
        versionName = "1.0.1"
    }

    // 서명 키는 저장소에 두지 않는다. 키가 바뀌면 이미 설치한 앱을 업데이트할 수 없다.
    val store = System.getenv("HMART_KEYSTORE")
    if (store != null) {
        signingConfigs.create("release") {
            storeFile = file(store)
            storePassword = System.getenv("HMART_KEYSTORE_PASSWORD")
            keyAlias = "hmart"
            keyPassword = storePassword
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            signingConfig = signingConfigs.findByName("release")
        }
    }
}

dependencies {
    implementation("com.google.androidbrowserhelper:androidbrowserhelper:2.8.0")
}
