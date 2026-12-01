import { Platform } from 'nitro-ui-core'
import {
  createBottomTabNavigator,
  createStackNavigator,
  NavigationContainer,
} from 'nitro-ui-navigation'
import exploreIcon from './assets/icons/explore.svg'
import homeIcon from './assets/icons/home.svg'
import { BrowseScreen } from './screens/BrowseScreen'
import { DetailsScreen } from './screens/DetailsScreen'
import { FiltersScreen } from './screens/FiltersScreen'
import { GalleryCommentsScreen } from './screens/GalleryCommentsScreen'
import { GalleryDownloadScreen } from './screens/GalleryDownloadScreen'
import { LoginScreen } from './screens/LoginScreen'
import { ReaderScreen } from './screens/ReaderScreen'
import { SettingsScreen, SettingsSectionScreen } from './screens/SettingsScreen'
import { ShelfScreen } from './screens/ShelfScreen'

const RootStack = createStackNavigator()
const Tab = createBottomTabNavigator()
const BrowseStack = createStackNavigator()
const ShelfStack = createStackNavigator()
const SettingsStack = createStackNavigator()

function BrowseStackScreen() {
  return (
    <BrowseStack.Navigator>
      <BrowseStack.Screen
        name="BrowseFeed"
        component={BrowseScreen}
        options={{ title: 'JHenTai Nitro' }}
      />
      <BrowseStack.Screen
        name="Filters"
        component={FiltersScreen}
        options={{ title: 'Filters' }}
      />
      <BrowseStack.Screen
        name="Details"
        component={DetailsScreen}
        options={({ route }: any) => ({
          title: route.params?.gallery?.title ?? 'Gallery',
        })}
      />
      <BrowseStack.Screen
        name="GalleryDownload"
        component={GalleryDownloadScreen}
        options={{ title: 'Download & H@H' }}
      />
      <BrowseStack.Screen
        name="GalleryComments"
        component={GalleryCommentsScreen}
        options={{ title: 'Comments' }}
      />
    </BrowseStack.Navigator>
  )
}

function ShelfStackScreen() {
  return (
    <ShelfStack.Navigator>
      <ShelfStack.Screen
        name="ShelfHome"
        component={ShelfScreen}
        options={{ title: 'Bookmarks' }}
      />
      <ShelfStack.Screen
        name="ShelfDetails"
        component={DetailsScreen}
        options={({ route }: any) => ({
          title: route.params?.gallery?.title ?? 'Gallery',
        })}
      />
      <ShelfStack.Screen
        name="GalleryDownload"
        component={GalleryDownloadScreen}
        options={{ title: 'Download & H@H' }}
      />
      <ShelfStack.Screen
        name="GalleryComments"
        component={GalleryCommentsScreen}
        options={{ title: 'Comments' }}
      />
    </ShelfStack.Navigator>
  )
}

function SettingsStackScreen() {
  return (
    <SettingsStack.Navigator>
      <SettingsStack.Screen
        name="SettingsHome"
        component={SettingsScreen}
        options={{ title: 'Settings' }}
      />
      <SettingsStack.Screen
        name="SettingsSection"
        component={SettingsSectionScreen}
        options={({ route }: any) => ({
          title: route.params?.title ?? 'Settings',
        })}
      />
      <SettingsStack.Screen
        name="Login"
        component={LoginScreen}
        options={{ title: 'Account Login' }}
      />
    </SettingsStack.Navigator>
  )
}

function MainTabs() {
  return (
    <Tab.Navigator>
      <Tab.Screen
        name="Browse"
        component={BrowseStackScreen}
        options={{
          tabBarIcon: Platform.select({
            ios: { sfSymbol: 'books.vertical.fill' },
            android: homeIcon,
          }),
        }}
      />
      <Tab.Screen
        name="Bookmarks"
        component={ShelfStackScreen}
        options={{
          tabBarIcon: Platform.select({
            ios: { sfSymbol: 'bookmark.fill' },
            android: exploreIcon,
          }),
        }}
      />
      <Tab.Screen
        name="Settings"
        component={SettingsStackScreen}
        options={{
          tabBarIcon: Platform.select({
            ios: { sfSymbol: 'gearshape.fill' },
            android: exploreIcon,
          }),
        }}
      />
    </Tab.Navigator>
  )
}

export function App() {
  return (
    <NavigationContainer>
      <RootStack.Navigator>
        <RootStack.Screen
          name="MainTabs"
          component={MainTabs}
          options={{ headerShown: false }}
        />
        <RootStack.Screen
          name="Reader"
          component={ReaderScreen}
          options={{ headerShown: false }}
        />
      </RootStack.Navigator>
    </NavigationContainer>
  )
}
